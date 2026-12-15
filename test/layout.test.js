import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildLayoutPrompt,
  mergeNativeText,
  normalizeBbox,
  normalizeBlockType,
  parseLayoutResponse,
} from '../host/layout.js'
import { PaperReaderError } from '../host/errors.js'

test('normalizeBbox accepts 0..1000, 0..1, and inverted width/height forms', () => {
  assert.deepEqual(normalizeBbox([100, 200, 300, 400]), [0.1, 0.2, 0.3, 0.4])
  assert.deepEqual(normalizeBbox([0.1, 0.2, 0.3, 0.4]), [0.1, 0.2, 0.3, 0.4])
  const widthHeight = normalizeBbox([500, 500, 100, 80])
  assert.ok(Math.abs(widthHeight[2] - 0.6) < 1e-9)
  assert.ok(Math.abs(widthHeight[3] - 0.58) < 1e-9)
  assert.equal(normalizeBbox([1, 2, 3]), null)
  assert.equal(normalizeBbox([1, 2, 3, 'x']), null)
  assert.equal(normalizeBbox([10, 10, 10, 10]), null)
  assert.equal(normalizeBbox([-50, -20, 2000, 3000])?.[0], 0)
})

test('normalizeBlockType maps model synonyms onto stable block types', () => {
  assert.equal(normalizeBlockType('heading'), 'title')
  assert.equal(normalizeBlockType('section_title'), 'title')
  assert.equal(normalizeBlockType('figure_caption'), 'caption')
  assert.equal(normalizeBlockType('figure'), 'image')
  assert.equal(normalizeBlockType('equation'), 'formula')
  assert.equal(normalizeBlockType('unexpected'), 'other')
})

test('parseLayoutResponse orders, normalizes, and renumbers blocks', () => {
  const raw = '```json\n' + JSON.stringify({
    blocks: [
      { id: 'r', type: 'paragraph', bbox: [100, 600, 900, 800], reading_order: 3, text: 'third' },
      { id: 'l', type: 'heading', bbox: [100, 100, 900, 200], reading_order: 1, text: 'Title' },
      { id: 'm', type: 'figure', bbox: [100, 300, 400, 500], reading_order: 2, text: 'should be removed' },
      { id: 'bad', type: 'paragraph', bbox: [5, 5, 5, 5], reading_order: 4, text: 'ignored' },
    ],
  }) + '\n```'
  const blocks = parseLayoutResponse(raw, 2)
  assert.equal(blocks.length, 3)
  assert.deepEqual(blocks.map(block => block.id), ['p2-b1', 'p2-b2', 'p2-b3'])
  assert.deepEqual(blocks.map(block => block.page), [2, 2, 2])
  assert.deepEqual(blocks.map(block => block.reading_order), [1, 2, 3])
  assert.equal(blocks[0].type, 'title')
  assert.equal(blocks[1].type, 'image')
  assert.equal(blocks[1].text, '')
  assert.equal(blocks[1].translatable, false)
  assert.equal(blocks[2].translatable, true)
  assert.deepEqual(blocks[0].bbox, [0.1, 0.1, 0.9, 0.2])
})

test('parseLayoutResponse fails explicitly on malformed or empty vision output', () => {
  assert.throws(
    () => parseLayoutResponse('not json', 1),
    error => error instanceof PaperReaderError && error.code === 'LAYOUT_PARSE_FAILED',
  )
  assert.throws(
    () => parseLayoutResponse('{"wrong":[]}', 1),
    error => error instanceof PaperReaderError && error.code === 'LAYOUT_PARSE_FAILED',
  )
  assert.throws(
    () => parseLayoutResponse('{"blocks":[]}', 1),
    error => error instanceof PaperReaderError && error.code === 'LAYOUT_EMPTY',
  )
})

test('buildLayoutPrompt keeps native pages layout-only and asks OCR pages for text', () => {
  const native = buildLayoutPrompt({ hasNativeText: true, page: 3 })
  const ocr = buildLayoutPrompt({ hasNativeText: false, page: 3 })
  assert.match(native, /Do not return text: native PDF text is merged locally/)
  assert.ok(!/"text"\s*:/.test(native), 'native prompt schema must not ask for text')
  assert.match(native, /Two-column reading order/)
  assert.match(ocr, /Transcribe the complete readable text/)
  assert.match(ocr, /"text"/)
  assert.match(native, /Never merge a figure with its caption/)
  assert.match(native, /Page 3\./)
  assert.ok(native.length < 1400, `native prompt should stay compact, got ${native.length} chars`)
})

test('mergeNativeText keeps two-column native items in their own blocks', () => {
  const blocks = [
    { id: 'left', page: 1, type: 'paragraph', text: '', bbox: [0.04, 0.1, 0.48, 0.9], reading_order: 1, translatable: true },
    { id: 'right', page: 1, type: 'paragraph', text: '', bbox: [0.52, 0.1, 0.96, 0.9], reading_order: 2, translatable: true },
    { id: 'image', page: 1, type: 'image', text: '', bbox: [0.1, 0.95, 0.9, 0.99], reading_order: 3, translatable: false },
  ]
  const items = [
    { text: 'Right line one.', bbox: [0.60, 0.20, 0.90, 0.23] },
    { text: 'Left line one.', bbox: [0.08, 0.20, 0.40, 0.23] },
    { text: 'Left line two.', bbox: [0.08, 0.25, 0.38, 0.28] },
    { text: 'Right line two.', bbox: [0.60, 0.25, 0.88, 0.28] },
  ]
  const merged = mergeNativeText(blocks, items)
  assert.equal(merged[0].text, 'Left line one.\nLeft line two.')
  assert.equal(merged[1].text, 'Right line one.\nRight line two.')
  assert.equal(merged[2].text, '')
  assert.deepEqual(blocks[0].bbox, [0.04, 0.1, 0.48, 0.9], 'input blocks are not mutated')
})

test('mergeNativeText prefers native text, falls back to model text, and joins one line', () => {
  const blocks = [
    { id: 'p', page: 1, type: 'paragraph', text: 'model fallback prose', bbox: [0.05, 0.1, 0.95, 0.3], reading_order: 1, translatable: true },
    { id: 'p2', page: 1, type: 'paragraph', text: 'no native item here', bbox: [0.05, 0.4, 0.95, 0.5], reading_order: 2, translatable: true },
  ]
  const items = [
    { text: 'Hello', bbox: [0.1, 0.15, 0.2, 0.18] },
    { text: 'world', bbox: [0.21, 0.15, 0.3, 0.18] },
    { text: 'again.', bbox: [0.1, 0.21, 0.25, 0.24] },
  ]
  const merged = mergeNativeText(blocks, items)
  assert.equal(merged[0].text, 'Hello world\nagain.')
  assert.equal(merged[1].text, 'no native item here')
})

test('mergeNativeText leaves blocks untouched when there are no native items', () => {
  const blocks = [{ id: 'p', page: 1, type: 'paragraph', text: 'ocr text survives', bbox: [0.1, 0.1, 0.9, 0.2], reading_order: 1, translatable: true }]
  const merged = mergeNativeText(blocks, [])
  assert.equal(merged[0].text, 'ocr text survives')
  assert.notEqual(merged[0].bbox, blocks[0].bbox)
})

test('mergeNativeText rebuilds bbox from native paragraph lines and rejects next-paragraph overreach', () => {
  const blocks = [
    { id: 'p1', page: 1, type: 'paragraph', text: '', bbox: [0.08, 0.08, 0.72, 0.35], reading_order: 1, translatable: true },
    { id: 'p2', page: 1, type: 'paragraph', text: '', bbox: [0.08, 0.31, 0.72, 0.42], reading_order: 2, translatable: true },
  ]
  const line = (text, cy) => ({ text, bbox: [0.10, cy - 0.01, 0.70, cy + 0.01] })
  const items = [
    line('First paragraph line one.', 0.10),
    line('First paragraph line two.', 0.13),
    line('First paragraph line three.', 0.16),
    line('Second paragraph line one.', 0.33),
    line('Second paragraph line two.', 0.36),
    line('Second paragraph line three.', 0.39),
  ]
  const merged = mergeNativeText(blocks, items)
  assert.equal(merged[0].text, 'First paragraph line one.\nFirst paragraph line two.\nFirst paragraph line three.')
  assert.equal(merged[1].text, 'Second paragraph line one.\nSecond paragraph line two.\nSecond paragraph line three.')
  assert.ok(!merged[0].text.includes('Second paragraph'))
  assert.ok(!merged[1].text.includes('First paragraph'))

  // The first visual block intentionally reaches into paragraph two. After the
  // native refinement its highlight must stop at the first paragraph's lines.
  const first = merged[0].bbox
  const second = merged[1].bbox
  for (const [actual, expected] of [
    [first[0], 0.10], [first[1], 0.09], [first[2], 0.70], [first[3], 0.17],
    [second[0], 0.10], [second[1], 0.32], [second[2], 0.70], [second[3], 0.40],
  ]) {
    assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`)
  }
})
