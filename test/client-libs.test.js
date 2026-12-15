import test from 'node:test'
import assert from 'node:assert/strict'
import {
  blockStyle,
  bubbleStyle,
  fittedPageWidth,
} from '../src/client/lib/geometry.js'
import {
  applyTransform,
  nativeItemsFromTextContent,
} from '../src/client/lib/native-text.js'
import {
  hashText,
  nextTranslationTarget,
  translationCacheKey,
} from '../src/client/lib/translation.js'
import { localizedError } from '../src/client/lib/errors.js'
import { copyText } from '../src/client/lib/clipboard.js'
import { normalizeMathDelimiters, renderMarkdown } from '../src/client/lib/markdown.js'
import {
  VISION_IMAGE_MAX_SIDE,
  visionImageDimensions,
} from '../src/client/lib/image.js'
import {
  compareLayoutJobs,
  LAYOUT_CONCURRENCY,
  RECOGNITION_RADIUS,
  withinRecognitionWindow,
} from '../src/client/lib/schedule.js'
import { extractPageInfo, buildSingleColumnPdf } from './helpers/fixtures.js'

test('blockStyle uses page-relative percentages and is independent of zoom', () => {
  const bbox = [0.1, 0.2, 0.6, 0.5]
  const style = blockStyle(bbox)
  assert.equal(style.left, '10.0000%')
  assert.equal(style.top, '20.0000%')
  assert.equal(style.width, '50.0000%')
  assert.equal(style.height, '30.0000%')
  // The same percentages are used at every zoom level; only the page wrapper changes.
  assert.deepEqual(blockStyle(bbox), style)
})

test('bubbleStyle stays near the block, inside the page, and flips above near the bottom', () => {
  const top = bubbleStyle([0.2, 0.1, 0.8, 0.3], 1000, 1300)
  assert.equal(top.width, '460px')
  assert.equal(top.left, '340px')
  assert.equal(top.top, '398px')
  assert.equal(top.bottom, undefined)
  assert.equal(top.maxHeight, '320px')

  const bottom = bubbleStyle([0.1, 0.7, 0.5, 0.9], 1000, 1300)
  assert.equal(bottom.left, '100px')
  assert.equal(bottom.top, undefined)
  assert.equal(bottom.bottom, '398px')

  const narrow = bubbleStyle([0.02, 0.1, 0.3, 0.3], 300, 400)
  assert.equal(narrow.width, '276px')
  assert.equal(narrow.left, '8px')
  assert.equal(narrow.maxHeight, '168px')

  // Doubling the page pixels doubles the anchor position, while the card width
  // stays readable; the overlay still points at the same source block.
  const zoomed = bubbleStyle([0.2, 0.1, 0.8, 0.3], 2000, 2600)
  assert.equal(zoomed.top, '788px')
  assert.equal(zoomed.left, '1140px')
})

test('fittedPageWidth fits available space between readable bounds', () => {
  assert.equal(fittedPageWidth(1200), 920)
  assert.equal(fittedPageWidth(600), 552)
  assert.equal(fittedPageWidth(120), 200)
})

test('native text items are converted with the PDF viewport transform', () => {
  const viewport = { width: 612, height: 792, scale: 1, transform: [1, 0, 0, -1, 0, 792] }
  const result = nativeItemsFromTextContent([
    { str: 'Hello', transform: [11, 0, 0, 11, 54, 674], width: 30, height: 11 },
    { str: '   ', transform: [11, 0, 0, 11, 0, 0], width: 10, height: 11 },
  ], viewport)
  assert.equal(result.items.length, 1)
  assert.equal(result.charCount, 5)
  const [x0, y0, x1, y1] = result.items[0].bbox
  assert.ok(Math.abs(x0 - 54 / 612) < 1e-9)
  assert.ok(Math.abs(x1 - 84 / 612) < 1e-9)
  assert.ok(Math.abs(y0 - (118 - 11) / 792) < 1e-9)
  assert.ok(Math.abs(y1 - (118 + 11 * 0.18) / 792) < 1e-9)
  assert.equal(applyTransform([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 3, 4])[4], 6)
  assert.equal(applyTransform([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 3, 4])[5], 8)
})

test('real PDF.js text content yields native items with normalized coordinates', async () => {
  const fixture = await buildSingleColumnPdf()
  const info = await extractPageInfo(fixture.bytes, 1)
  assert.ok(info.items.length > 10)
  const title = info.items.find(item => item.text.includes('On-Demand Translation'))
  assert.ok(title !== undefined)
  assert.ok(title.bbox[0] >= 0 && title.bbox[2] <= 1)
  assert.ok(title.bbox[1] >= 0 && title.bbox[3] <= 1)
  assert.ok(title.bbox[2] > title.bbox[0] && title.bbox[3] > title.bbox[1])
  const page2 = await extractPageInfo(fixture.bytes, 2)
  assert.ok(page2.items.some(item => item.text.includes('results section')))
})

test('clicking the same block toggles it closed; another block becomes the new target', () => {
  const first = nextTranslationTarget(null, 1, 'p1-b2')
  assert.deepEqual(first, { page: 1, blockId: 'p1-b2' })
  assert.equal(nextTranslationTarget(first, 1, 'p1-b2'), null)
  assert.deepEqual(nextTranslationTarget(first, 1, 'p1-b3'), { page: 1, blockId: 'p1-b3' })
  assert.deepEqual(nextTranslationTarget(first, 2, 'p1-b2'), { page: 2, blockId: 'p1-b2' })
})

test('translation cache keys change with page, block, and source text', () => {
  const block = { id: 'p1-b2', text: 'Only this paragraph.' }
  const key = translationCacheKey(1, block)
  assert.notEqual(key, translationCacheKey(2, block))
  assert.notEqual(key, translationCacheKey(1, { id: 'p1-b3', text: block.text }))
  assert.notEqual(key, translationCacheKey(1, { id: block.id, text: 'Changed text.' }))
  assert.equal(key, translationCacheKey(1, { ...block }))
  assert.equal(hashText('abc'), hashText('abc'))
})

test('localizedError maps stable codes and falls back to the Host message', () => {
  const t = key => ({
    'error.visionAuth': 'localized auth text',
    'error.network': 'localized network text',
  }[key] ?? key)
  assert.equal(localizedError({ code: 'VISION_AUTH_REQUIRED', message: 'host auth text' }, t), 'localized auth text')
  assert.equal(localizedError({ code: 'HTTP_500', message: 'Chinese host message' }, t), 'localized network text')
  assert.equal(localizedError({ code: 'UNKNOWN_CODE', message: 'host detail' }, t), 'host detail')
  assert.equal(localizedError({ code: 'UNKNOWN_CODE', message: '' }, t), 'error.generic')
})

test('vision page images are capped at 1400px on the longest side without changing aspect', () => {
  assert.equal(VISION_IMAGE_MAX_SIDE, 1400)
  assert.deepEqual(visionImageDimensions(1592, 2060), { width: 1082, height: 1400, scale: 1400 / 2060 })
  assert.deepEqual(visionImageDimensions(3000, 1000), { width: 1400, height: 467, scale: 1400 / 3000 })
  assert.deepEqual(visionImageDimensions(800, 600), { width: 800, height: 600, scale: 1 })
})

test('recognition queue prioritizes the current page and keeps only one neighbor per side', () => {
  assert.equal(LAYOUT_CONCURRENCY, 1)
  assert.equal(RECOGNITION_RADIUS, 1)
  assert.equal(withinRecognitionWindow(9, 10), true)
  assert.equal(withinRecognitionWindow(11, 10), true)
  assert.equal(withinRecognitionWindow(12, 10), false)
  assert.equal(withinRecognitionWindow(8, 10), false)
  const jobs = [
    { pageNum: 5, sequence: 1 },
    { pageNum: 10, sequence: 2 },
    { pageNum: 9, sequence: 3 },
    { pageNum: 11, sequence: 4 },
  ]
  jobs.sort((a, b) => compareLayoutJobs(a, b, 10))
  assert.deepEqual(jobs.map(job => job.pageNum), [10, 9, 11, 5])
})

test('translated Markdown renders formatting, tables, and math', () => {
  const html = renderMarkdown([
    '- **关键点**：$x_i^2 + y_i$',
    '- `inline code`',
    '',
    '\\[',
    '\\sum_{i=1}^{n} x_i',
    '\\]',
    '',
    '| 项 | 值 |',
    '|---|---|',
    '| $\\alpha$ | 1 |',
  ].join('\n'))
  assert.match(html, /<ul>/)
  assert.match(html, /<strong>关键点<\/strong>/)
  assert.match(html, /<code>inline code<\/code>/)
  assert.match(html, /class="katex"/)
  assert.match(html, /class="katex-display"/)
  assert.match(html, /<table>/)
})

test('translation Markdown escapes raw HTML, drops images, and rejects unsafe links', () => {
  const html = renderMarkdown('hello <b>raw</b> <script>x</script> [bad](javascript:alert(1)) ![remote](https://example.com/a.png) [safe](https://example.com)')
  assert.match(html, /&lt;b&gt;raw&lt;\/b&gt;/)
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/)
  assert.match(html, /href="https:\/\/example.com"/)
  assert.doesNotMatch(html, /<script|<b>|<img|javascript:/i)
})

test('math delimiters work outside code while code keeps literal dollars', () => {
  const normalized = normalizeMathDelimiters('inline \\(a^2+b^2\\) and\n\\[\n\\int_0^1 x dx\n\\]\n`\\(not math\\)`')
  assert.match(normalized, /\$a\^2\+b\^2\$/)
  assert.match(normalized, /\$\$ \\int_0\^1 x dx \$\$/)
  assert.match(normalized, /`\\\(not math\\\)`/)
  const html = renderMarkdown('`$not math$` and $x$ and \\[\\frac{1}{2}\\]')
  assert.match(html, /<code>\$not math\$<\/code>/)
  assert.equal((html.match(/class="katex"/g) ?? []).length, 2)
})

test('clipboard copy uses writeText and reports failure when no fallback exists', async () => {
  let copied = null
  const clipboard = { writeText: async text => { copied = text } }
  assert.equal(await copyText('译文', clipboard), true)
  assert.equal(copied, '译文')
  const failing = { writeText: async () => { throw new Error('denied') } }
  assert.equal(await copyText('译文', failing), false)
})
