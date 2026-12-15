/** Deterministic PDF fixtures used by the paper-reader tests. */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createCanvas } from '@napi-rs/canvas'
import { nativeItemsFromTextContent } from '../../src/client/lib/native-text.js'

const PAGE_W = 612
const PAGE_H = 792

/** Natural reading order for the single-column fixture. */
export const SINGLE_COLUMN_BLOCKS = [
  { id: 'title', type: 'title', bbox: [0.07, 0.03, 0.75, 0.09], expect: 'On-Demand Translation' },
  { id: 'heading', type: 'title', bbox: [0.07, 0.10, 0.40, 0.135], expect: '1 Introduction' },
  { id: 'para1', type: 'paragraph', bbox: [0.07, 0.14, 0.78, 0.195], expect: 'Only the block' },
  { id: 'image', type: 'image', bbox: [0.07, 0.30, 0.47, 0.457], expect: '' },
  { id: 'caption', type: 'caption', bbox: [0.07, 0.462, 0.58, 0.49], expect: 'Figure 1' },
  { id: 'table', type: 'table', bbox: [0.54, 0.35, 0.88, 0.43], expect: 'Accuracy' },
  { id: 'formula', type: 'formula', bbox: [0.35, 0.51, 0.68, 0.56], expect: 'E = mc' },
  { id: 'para2', type: 'paragraph', bbox: [0.07, 0.59, 0.78, 0.655], expect: 'second paragraph' },
  { id: 'footer', type: 'footer', bbox: [0.47, 0.915, 0.53, 0.95], expect: '1' },
]

/** Natural reading order for the two-column fixture. */
export const DOUBLE_COLUMN_BLOCKS = [
  { id: 'title', type: 'title', bbox: [0.05, 0.03, 0.80, 0.09], expect: 'Two Columns Are Read in Order' },
  { id: 'left-heading', type: 'title', bbox: [0.05, 0.10, 0.36, 0.13], expect: '1 Left Column' },
  { id: 'left-para1', type: 'paragraph', bbox: [0.05, 0.135, 0.47, 0.19], expect: 'Left column first line' },
  { id: 'left-para2', type: 'paragraph', bbox: [0.05, 0.225, 0.47, 0.29], expect: 'Left paragraph two' },
  { id: 'left-para3', type: 'paragraph', bbox: [0.05, 0.295, 0.47, 0.335], expect: 'Left paragraph three' },
  { id: 'right-heading', type: 'title', bbox: [0.52, 0.10, 0.85, 0.13], expect: '2 Right Column' },
  { id: 'right-para1', type: 'paragraph', bbox: [0.52, 0.135, 0.95, 0.19], expect: 'Right column first line' },
  { id: 'right-image', type: 'image', bbox: [0.53, 0.24, 0.83, 0.37], expect: '' },
  { id: 'right-caption', type: 'caption', bbox: [0.53, 0.375, 0.88, 0.405], expect: 'Figure 2' },
]

async function drawLine(page, font, text, x, y, size) {
  page.drawText(text, { x, y, size, font, color: rgb(0.08, 0.1, 0.12) })
}

async function embedBaseFonts(pdf) {
  return {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  }
}

/** Single-column paper with title, prose, figure, caption, table, formula. */
export async function buildSingleColumnPdf() {
  const pdf = await PDFDocument.create()
  const fonts = await embedBaseFonts(pdf)
  const page = pdf.addPage([PAGE_W, PAGE_H])
  await drawLine(page, fonts.bold, 'On-Demand Translation of English Papers', 54, 740, 20)
  await drawLine(page, fonts.bold, '1 Introduction', 54, 700, 14)
  await drawLine(page, fonts.regular, 'This paper studies how readers translate', 54, 674, 11)
  await drawLine(page, fonts.regular, 'academic papers on demand. Only the block', 54, 658, 11)
  await drawLine(page, fonts.regular, 'that the reader clicks is sent to a model.', 54, 642, 11)

  page.drawRectangle({
    x: 60, y: 430, width: 200, height: 120,
    color: rgb(0.16, 0.42, 0.74), borderColor: rgb(0.08, 0.2, 0.36), borderWidth: 1,
  })
  page.drawRectangle({ x: 90, y: 462, width: 80, height: 56, color: rgb(0.82, 0.9, 0.98) })
  await drawLine(page, fonts.regular, 'Figure 1: A separate caption for the figure.', 60, 408, 10)

  await drawLine(page, fonts.bold, 'Method       Accuracy', 340, 498, 11)
  await drawLine(page, fonts.regular, 'Ours         93.1', 340, 478, 11)
  await drawLine(page, fonts.regular, 'Baseline     88.4', 340, 458, 11)
  page.drawLine({ start: { x: 336, y: 512 }, end: { x: 470, y: 512 }, thickness: 0.8, color: rgb(0.2, 0.2, 0.2) })
  page.drawLine({ start: { x: 336, y: 490 }, end: { x: 470, y: 490 }, thickness: 0.5, color: rgb(0.4, 0.4, 0.4) })

  await drawLine(page, fonts.regular, 'E = mc^2 + alpha', 240, 360, 16)
  await drawLine(page, fonts.regular, 'A second paragraph sits below the formula.', 54, 310, 11)
  await drawLine(page, fonts.regular, 'It must not be merged with the first one,', 54, 294, 11)
  await drawLine(page, fonts.regular, 'even though both are body prose.', 54, 278, 11)
  await drawLine(page, fonts.regular, '1', 300, 40, 10)

  const page2 = pdf.addPage([PAGE_W, PAGE_H])
  await drawLine(page2, fonts.bold, '2 Results', 54, 740, 14)
  await drawLine(page2, fonts.regular, 'The results section has its own paragraph', 54, 704, 11)
  await drawLine(page2, fonts.regular, 'and must stay independent from page one.', 54, 688, 11)
  await drawLine(page2, fonts.regular, 'A second results paragraph is separate.', 54, 620, 11)
  await drawLine(page2, fonts.regular, '2', 300, 40, 10)

  return { bytes: await pdf.save(), pageCount: 2, width: PAGE_W, height: PAGE_H }
}

/** Two-column paper whose columns must not be interleaved. */
export async function buildDoubleColumnPdf() {
  const pdf = await PDFDocument.create()
  const fonts = await embedBaseFonts(pdf)
  const page = pdf.addPage([PAGE_W, PAGE_H])
  await drawLine(page, fonts.bold, 'Two Columns Are Read in Order', 40, 744, 19)

  await drawLine(page, fonts.bold, '1 Left Column', 40, 706, 13)
  await drawLine(page, fonts.regular, 'Left column first line of text.', 40, 680, 10.5)
  await drawLine(page, fonts.regular, 'Left column second line of text.', 40, 666, 10.5)
  await drawLine(page, fonts.regular, 'Left column third line of text.', 40, 652, 10.5)
  await drawLine(page, fonts.regular, 'Left paragraph two explains the method.', 40, 606, 10.5)
  await drawLine(page, fonts.regular, 'It is a distinct natural paragraph.', 40, 592, 10.5)
  await drawLine(page, fonts.regular, 'Left paragraph three reports details.', 40, 542, 10.5)
  await drawLine(page, fonts.regular, 'It should remain a third block.', 40, 528, 10.5)

  await drawLine(page, fonts.bold, '2 Right Column', 325, 706, 13)
  await drawLine(page, fonts.regular, 'Right column first line of text.', 325, 680, 10.5)
  await drawLine(page, fonts.regular, 'Right column second line of text.', 325, 666, 10.5)
  await drawLine(page, fonts.regular, 'Right column third line of text.', 325, 652, 10.5)
  page.drawRectangle({
    x: 330, y: 500, width: 180, height: 100,
    color: rgb(0.2, 0.55, 0.45), borderColor: rgb(0.08, 0.28, 0.23), borderWidth: 1,
  })
  page.drawRectangle({ x: 360, y: 525, width: 80, height: 50, color: rgb(0.84, 0.95, 0.9) })
  await drawLine(page, fonts.regular, 'Figure 2: Right column figure.', 330, 480, 9.5)
  await drawLine(page, fonts.regular, '1', 300, 40, 10)

  return { bytes: await pdf.save(), pageCount: 1, width: PAGE_W, height: PAGE_H }
}

/** A text-free PDF page containing only a rasterized rendering of page 1. */
export async function buildScannedPdf() {
  const source = await buildSingleColumnPdf()
  const doc = await getDocument({ data: source.bytes, verbosity: 0, useSystemFonts: false }).promise
  try {
    const page = await doc.getPage(1)
    const viewport = page.getViewport({ scale: 1.5 })
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
    const context = canvas.getContext('2d')
    await page.render({ canvasContext: context, viewport }).promise
    const jpeg = canvas.toBuffer('image/jpeg', 88)

    const scanned = await PDFDocument.create()
    const image = await scanned.embedJpg(jpeg)
    const target = scanned.addPage([PAGE_W, PAGE_H])
    target.drawImage(image, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })
    return { bytes: await scanned.save(), pageCount: 1, width: PAGE_W, height: PAGE_H, imageBytes: jpeg.length }
  } finally {
    await doc.destroy()
  }
}

/** Convert fixture blocks to the 0..1000 shape the vision prompt requests. */
export function asVisionBlocks(blocks, text = '') {
  return blocks.map((block, index) => ({
    id: block.id,
    type: block.type,
    bbox: block.bbox.map(value => Math.round(value * 1000)),
    reading_order: index + 1,
    text: block.type === 'image' ? '' : text,
  }))
}

/** Extract native PDF text items the same way the browser client does. */
export async function extractPageInfo(bytes, pageNumber = 1) {
  // PDF.js may transfer the input view's buffer to its worker, so hand it a copy.
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false }).promise
  try {
    const page = await doc.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    return {
      pageSize: { width: viewport.width, height: viewport.height },
      ...nativeItemsFromTextContent(content.items, viewport),
    }
  } finally {
    await doc.destroy()
  }
}
