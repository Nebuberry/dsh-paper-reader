/**
 * Local single-page timing probe for the parts that do not need a model call:
 * PDF.js page lookup/render, native-text extraction, display JPEG encode,
 * downscaled vision JPEG encode, and Host layout post-processing.
 *
 * The live model phase (visionCallMs) is printed by the installed plugin's
 * Host log because it needs the user's DeepSeek account. This probe uses the
 * Node canvas backend, so absolute numbers differ from Chromium; it exists to
 * show which side is worth optimizing.
 */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createCanvas } from '@napi-rs/canvas'
import { buildSingleColumnPdf, SINGLE_COLUMN_BLOCKS, asVisionBlocks } from '../test/helpers/fixtures.js'
import { nativeItemsFromTextContent } from '../src/client/lib/native-text.js'
import { parseLayoutResponse, mergeNativeText } from '../host/layout.js'

const MAX_DISPLAY_SCALE = 2.6
const MAX_DISPLAY_SIDE = 2400
const VISION_MAX_SIDE = 1400
const VISION_QUALITY = 0.85

const round = value => Math.round(value * 10) / 10
const { bytes } = await buildSingleColumnPdf()
const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false }).promise
try {
  const page = await doc.getPage(1)
  const base = page.getViewport({ scale: 1 })
  const displayScale = Math.max(1, Math.min(MAX_DISPLAY_SCALE, MAX_DISPLAY_SIDE / base.width, MAX_DISPLAY_SIDE / base.height))
  const displayViewport = page.getViewport({ scale: displayScale })
  const displayCanvas = createCanvas(Math.ceil(displayViewport.width), Math.ceil(displayViewport.height))
  const displayContext = displayCanvas.getContext('2d')
  let started = performance.now()
  const renderedPage = await doc.getPage(1)
  const pageLookupMs = performance.now() - started
  started = performance.now()
  await renderedPage.render({ canvasContext: displayContext, viewport: displayViewport }).promise
  const canvasRenderMs = performance.now() - started
  started = performance.now()
  const textContent = await renderedPage.getTextContent()
  const native = nativeItemsFromTextContent(textContent.items, base)
  const nativeTextMs = performance.now() - started

  started = performance.now()
  const fullJpeg = displayCanvas.toBuffer('image/jpeg', 90)
  const fullEncodeMs = performance.now() - started

  const visionScale = Math.min(1, VISION_MAX_SIDE / Math.max(displayCanvas.width, displayCanvas.height))
  const visionWidth = Math.max(1, Math.round(displayCanvas.width * visionScale))
  const visionHeight = Math.max(1, Math.round(displayCanvas.height * visionScale))
  started = performance.now()
  const visionCanvas = createCanvas(visionWidth, visionHeight)
  const visionContext = visionCanvas.getContext('2d')
  visionContext.imageSmoothingEnabled = true
  visionContext.imageSmoothingQuality = 'high'
  visionContext.drawImage(displayCanvas, 0, 0, visionWidth, visionHeight)
  const visionJpeg = visionCanvas.toBuffer('image/jpeg', Math.round(VISION_QUALITY * 100))
  const visionEncodeMs = performance.now() - started

  started = performance.now()
  const parsed = parseLayoutResponse(JSON.stringify({ blocks: asVisionBlocks(SINGLE_COLUMN_BLOCKS) }), 1)
  const blocks = mergeNativeText(parsed, native.items)
  const postProcessMs = performance.now() - started

  console.log(JSON.stringify({
    note: 'Node canvas probe; model call timing comes from the plugin Host log.',
    page: { width: base.width, height: base.height },
    display: {
      scale: round(displayScale),
      width: displayCanvas.width,
      height: displayCanvas.height,
      pageLookupMs: round(pageLookupMs),
      canvasRenderMs: round(canvasRenderMs),
      nativeTextMs: round(nativeTextMs),
      jpegBytes: fullJpeg.length,
      jpegEncodeMs: round(fullEncodeMs),
    },
    visionImage: {
      width: visionWidth,
      height: visionHeight,
      jpegBytes: visionJpeg.length,
      encodeMs: round(visionEncodeMs),
    },
    postProcess: {
      nativeItems: native.items.length,
      nativeChars: native.charCount,
      blocks: blocks.length,
      postProcessMs: round(postProcessMs),
    },
    modelCall: 'not measured here; see Host log paper-reader: page N layout timing',
  }, null, 2))
} finally {
  await doc.destroy()
}
