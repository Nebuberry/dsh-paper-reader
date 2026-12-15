/** Layout prompt, response normalization, and native-text merging. */
import { PaperReaderError } from './errors.js'

export const VISION_MODEL = 'deepseek-flash'
export const TARGET_LANGUAGE = 'zh-CN'
export const LAYOUT_PROMPT_VERSION = 'layout-v2'
export const TRANSLATION_PROMPT_VERSION = 'translate-v2'

/** Block types the Client may draw as clickable text. Images never translate. */
export const TRANSLATABLE_TYPES = new Set(['title', 'paragraph', 'caption', 'list', 'table'])

export const BLOCK_TYPES = new Set([
  'title', 'paragraph', 'image', 'caption', 'table', 'formula', 'list',
  'reference', 'header', 'footer', 'other',
])

const TYPE_ALIASES = new Map([
  ['heading', 'title'],
  ['section_title', 'title'],
  ['section heading', 'title'],
  ['heading_title', 'title'],
  ['text', 'paragraph'],
  ['body', 'paragraph'],
  ['body_text', 'paragraph'],
  ['prose', 'paragraph'],
  ['figure', 'image'],
  ['picture', 'image'],
  ['diagram', 'image'],
  ['chart', 'image'],
  ['photo', 'image'],
  ['graphic', 'image'],
  ['figure_caption', 'caption'],
  ['table_caption', 'caption'],
  ['caption_text', 'caption'],
  ['equation', 'formula'],
  ['math', 'formula'],
  ['formula_block', 'formula'],
  ['list_item', 'list'],
  ['bullet_list', 'list'],
  ['numbered_list', 'list'],
  ['table_text', 'table'],
  ['bibliography', 'reference'],
  ['citation', 'reference'],
  ['running_header', 'header'],
  ['page_number', 'footer'],
  ['running_footer', 'footer'],
])

/** Convert a model bbox (0..1000 or 0..1) into clamped 0..1 coordinates. */
export function normalizeBbox(value) {
  if (!Array.isArray(value) || value.length !== 4) return null
  const raw = value.map(Number)
  if (raw.some(number => !Number.isFinite(number))) return null
  const scale = Math.max(...raw) > 1.5 ? 1000 : 1
  let x0 = raw[0] / scale
  let y0 = raw[1] / scale
  let x1 = raw[2] / scale
  let y1 = raw[3] / scale
  // Some models answer [x, y, width, height] despite the schema. Accept that
  // only when the second corner would otherwise be inverted.
  if (raw[2] < raw[0]) x1 = x0 + raw[2] / scale
  if (raw[3] < raw[1]) y1 = y0 + raw[3] / scale
  x0 = clamp01(x0)
  y0 = clamp01(y0)
  x1 = clamp01(x1)
  y1 = clamp01(y1)
  if (x1 - x0 < 0.004 || y1 - y0 < 0.003) return null
  return [x0, y0, x1, y1]
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value))
}

export function normalizeBlockType(value) {
  if (typeof value !== 'string') return 'other'
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (BLOCK_TYPES.has(key)) return key
  return TYPE_ALIASES.get(key) ?? 'other'
}

/**
 * Build the single-page vision prompt. The model sees only the rendered page
 * image and this instruction; native text is merged locally and never sent to
 * the vision model.
 */
export function buildLayoutPrompt({ hasNativeText, page }) {
  const schema = hasNativeText
    ? '{"blocks":[{"id":"b1","type":"title","bbox":[l,t,r,b],"reading_order":1}]}'
    : '{"blocks":[{"id":"b1","type":"paragraph","bbox":[l,t,r,b],"reading_order":1,"text":"..."}]}'
  const textRule = hasNativeText
    ? 'Do not return text: native PDF text is merged locally. Use image blocks for non-text figures.'
    : 'Transcribe the complete readable text of each block in "text"; use an empty string for image blocks.'
  return [
    'Analyze the attached page image of an English academic paper. Return one JSON object only, with no Markdown fences or prose.',
    `Shape: ${schema}`,
    'bbox uses integers 0..1000, origin at the top-left: [left, top, right, bottom]. reading_order is 1..N in natural reading order.',
    'Types: title (paper/section headings), paragraph, image (figures/photos/charts), caption (figure/table captions), table, formula, list, reference, header, footer.',
    'Segment every title, natural paragraph, image, caption, table, display formula, and list into its own block. Never merge two paragraphs. Never merge a figure with its caption or nearby prose. A bbox must tightly enclose only its own block.',
    textRule,
    'Two-column reading order: full-width items at the top, then the whole left column top-to-bottom, then the whole right column top-to-bottom, then full-width items at the bottom. Never interleave columns.',
    `Page ${page}. If the page is genuinely empty return {"blocks":[]}.`,
  ].join('\n')
}

/** Extract a JSON object from a model response that may contain code fences. */
export function parseLayoutResponse(raw, page) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new PaperReaderError('deepseek-flash 返回了空的版面结果。', 'LAYOUT_PARSE_FAILED')
  }
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  let object
  try {
    object = JSON.parse(cleaned)
  } catch {
    const first = cleaned.indexOf('{')
    const last = cleaned.lastIndexOf('}')
    if (first < 0 || last <= first) {
      throw new PaperReaderError(
        'deepseek-flash 返回的版面结果不是有效 JSON。',
        'LAYOUT_PARSE_FAILED',
        { snippet: cleaned.slice(0, 400) },
      )
    }
    try {
      object = JSON.parse(cleaned.slice(first, last + 1))
    } catch (error) {
      throw new PaperReaderError(
        `deepseek-flash 返回的版面结果无法解析为 JSON：${error instanceof Error ? error.message : String(error)}`,
        'LAYOUT_PARSE_FAILED',
        { snippet: cleaned.slice(0, 400) },
      )
    }
  }

  const list = Array.isArray(object)
    ? object
    : Array.isArray(object?.blocks) ? object.blocks : null
  if (list === null) {
    throw new PaperReaderError(
      'deepseek-flash 返回的 JSON 缺少 blocks 数组。',
      'LAYOUT_PARSE_FAILED',
      { snippet: cleaned.slice(0, 400) },
    )
  }

  const staged = []
  list.forEach((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return
    const bbox = normalizeBbox(entry.bbox)
    if (bbox === null) return
    const type = normalizeBlockType(entry.type)
    const rawOrder = Number(entry.reading_order)
    const order = Number.isFinite(rawOrder) ? rawOrder : index + 1
    staged.push({
      type,
      bbox,
      text: type === 'image' ? '' : typeof entry.text === 'string' ? entry.text.trim() : '',
      order,
      index,
    })
  })

  if (staged.length === 0) {
    throw new PaperReaderError(
      'deepseek-flash 没有返回有效的版面内容块。',
      'LAYOUT_EMPTY',
      { snippet: cleaned.slice(0, 400) },
    )
  }

  staged.sort((a, b) =>
    a.order - b.order
    || a.bbox[1] - b.bbox[1]
    || a.bbox[0] - b.bbox[0]
    || a.index - b.index)

  return staged.map((block, index) => ({
    id: `p${page}-b${index + 1}`,
    page,
    type: block.type,
    text: block.text,
    bbox: block.bbox,
    reading_order: index + 1,
    translatable: TRANSLATABLE_TYPES.has(block.type),
  }))
}

export function countNativeChars(items) {
  let total = 0
  for (const item of items) {
    if (typeof item?.text === 'string') total += item.text.replace(/\s+/g, '').length
  }
  return total
}

function intersectionArea(a, b) {
  const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
  const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  return width > 0 && height > 0 ? width * height : 0
}

function area(box) {
  return Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1])
}

function center(box) {
  return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
}

function boxDistance(point, box) {
  const dx = Math.max(box[0] - point[0], 0, point[0] - box[2])
  const dy = Math.max(box[1] - point[1], 0, point[1] - box[3])
  return Math.hypot(dx, dy)
}

function pointInBox(point, box) {
  return point[0] >= box[0] && point[0] <= box[2] && point[1] >= box[1] && point[1] <= box[3]
}

function unionBox(boxes) {
  let x0 = 1
  let y0 = 1
  let x1 = 0
  let y1 = 0
  for (const box of boxes) {
    x0 = Math.min(x0, box[0])
    y0 = Math.min(y0, box[1])
    x1 = Math.max(x1, box[2])
    y1 = Math.max(y1, box[3])
  }
  return [clamp01(x0), clamp01(y0), clamp01(x1), clamp01(y1)]
}

function median(values) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

function quantile(values, fraction) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * fraction)))
  return sorted[index]
}

/** Group native text items into physical lines, never across a column gap. */
function buildTextLines(items) {
  const sorted = items
    .map(item => {
      const width = item.bbox[2] - item.bbox[0]
      const height = item.bbox[3] - item.bbox[1]
      return {
        ...item,
        width,
        height,
        cy: (item.bbox[1] + item.bbox[3]) / 2,
        cx: (item.bbox[0] + item.bbox[2]) / 2,
      }
    })
    .sort((a, b) => a.cy - b.cy || a.cx - b.cx)

  const lines = []
  for (const item of sorted) {
    const tolerance = Math.max(0.005, Math.min(item.height, 0.02) * 0.5)
    let best = null
    let bestVertical = Infinity
    let bestGap = Infinity
    for (const line of lines) {
      const vertical = Math.abs(line.cy - item.cy)
      if (vertical > tolerance) continue
      const horizontalGap = Math.max(
        item.bbox[0] - line.bbox[2],
        line.bbox[0] - item.bbox[2],
      )
      if (horizontalGap > Math.max(0.02, 2.5 * Math.max(item.height, line.height))) continue
      if (vertical < bestVertical - 1e-9
        || (Math.abs(vertical - bestVertical) <= 1e-9 && horizontalGap < bestGap)) {
        best = line
        bestVertical = vertical
        bestGap = horizontalGap
      }
    }
    if (best === null) {
      lines.push({
        items: [item],
        bbox: [...item.bbox],
        cy: item.cy,
        width: item.width,
        height: item.height,
      })
    } else {
      best.items.push(item)
      best.bbox = unionBox([best.bbox, item.bbox])
      best.cy = (best.bbox[1] + best.bbox[3]) / 2
      best.width = best.bbox[2] - best.bbox[0]
      best.height = best.bbox[3] - best.bbox[1]
    }
  }

  return lines
    .map(line => {
      const items = [...line.items].sort((a, b) => a.bbox[0] - b.bbox[0])
      const bbox = line.bbox
      const text = joinLineItems(items)
      return {
        items,
        bbox,
        text,
        width: bbox[2] - bbox[0],
        height: bbox[3] - bbox[1],
        cy: (bbox[1] + bbox[3]) / 2,
        cx: (bbox[0] + bbox[2]) / 2,
      }
    })
    .filter(line => line.text !== '')
    .sort((a, b) => a.cy - b.cy || a.cx - b.cx)
}

/**
 * Group lines into paragraph-sized native groups. A group never crosses a
 * normal paragraph gap (or a column gap), so a vision bbox that reaches into
 * the next paragraph cannot claim that paragraph's lines.
 */
function buildLineGroups(lines) {
  if (lines.length === 0) return []
  const heightMedian = median(lines.map(line => line.height).filter(height => height > 0))

  const nearestGaps = []
  for (const line of lines) {
    let nearest = Infinity
    for (const other of lines) {
      if (other === line) continue
      if (other.cy - line.cy < 0.35 * Math.min(line.height, other.height)) continue
      const overlap = Math.min(line.bbox[2], other.bbox[2]) - Math.max(line.bbox[0], other.bbox[0])
      if (overlap < 0.3 * Math.min(line.width, other.width)) continue
      const gap = other.bbox[1] - line.bbox[3]
      if (gap < -0.3 * Math.min(line.height, other.height)) continue
      nearest = Math.min(nearest, Math.max(0, gap))
    }
    if (nearest !== Infinity) nearestGaps.push(nearest)
  }
  // The lower quartile approximates normal within-paragraph line spacing; a
  // median would be inflated by headings, captions, and other lone lines and
  // could merge a heading into the paragraph below it.
  const normalGap = quantile(nearestGaps, 0.25)
  const gapThreshold = Math.max(
    heightMedian * 0.65,
    Math.min(normalGap * 2.2, heightMedian * 0.9),
    0.010,
  )

  const sorted = [...lines].sort((a, b) => a.cy - b.cy || a.cx - b.cx)
  const groups = []
  for (const line of sorted) {
    let best = null
    let bestGap = Infinity
    let bestOverlap = -1
    for (const group of groups) {
      const last = group.lastLine
      if (line.cy - last.cy < 0.35 * Math.min(line.height, last.height)) continue
      const overlapWidth = Math.min(line.bbox[2], last.bbox[2]) - Math.max(line.bbox[0], last.bbox[0])
      const overlapRatio = overlapWidth / Math.min(line.width, last.width)
      if (overlapRatio < 0.3) continue
      const gap = line.bbox[1] - last.bbox[3]
      if (gap < -0.3 * Math.min(line.height, last.height) || gap > gapThreshold) continue
      if (gap < bestGap - 1e-9
        || (Math.abs(gap - bestGap) <= 1e-9 && overlapRatio > bestOverlap)) {
        best = group
        bestGap = gap
        bestOverlap = overlapRatio
      }
    }
    if (best === null) {
      groups.push({ lines: [line], lastLine: line, bbox: [...line.bbox] })
    } else {
      best.lines.push(line)
      best.lastLine = line
      best.bbox = unionBox([best.bbox, line.bbox])
    }
  }
  return groups
}

/**
 * Match native paragraph groups to the visual blocks, then rebuild each
 * block's text and bbox from the actual native lines.
 *
 * Text is still preferred from PDF.js because it has the real characters.
 * The visual bbox is only a matcher here: the highlight rectangle becomes the
 * union of the native line boxes, which fixes both missed lines and boxes
 * that reach into the following paragraph. Blocks with no native match keep
 * the vision text and bbox (text inside figures, or scanned pages).
 */
export function mergeNativeText(blocks, nativeItems) {
  const items = []
  if (Array.isArray(nativeItems)) {
    for (const input of nativeItems) {
      if (typeof input?.text !== 'string' || input.text.trim() === '') continue
      const bbox = normalizeBbox(input.bbox)
      if (bbox === null) continue
      items.push({ text: input.text.trim(), bbox })
    }
  }
  if (items.length === 0) return blocks.map(block => ({ ...block, bbox: [...block.bbox] }))

  const lines = buildTextLines(items)
  const groups = buildLineGroups(lines)
  if (groups.length === 0) return blocks.map(block => ({ ...block, bbox: [...block.bbox] }))

  const candidates = blocks
    .map((block, index) => ({ block, index, box: block.bbox, boxArea: area(block.bbox) }))
    .filter(candidate => candidate.block.type !== 'image' && candidate.boxArea > 0)
  if (candidates.length === 0) return blocks.map(block => ({ ...block, bbox: [...block.bbox] }))

  /** @type {Map<number, object[]>} */
  const assigned = new Map()
  for (const group of groups) {
    const groupArea = Math.max(area(group.bbox), 1e-9)
    const groupCenter = center(group.bbox)
    let best = null
    let bestScore = -Infinity
    for (const candidate of candidates) {
      const overlap = intersectionArea(group.bbox, candidate.box)
      const overlapRatio = overlap / groupArea
      let score = -1
      if (overlapRatio > 0) {
        const blockCenterInside = pointInBox(center(candidate.box), group.bbox)
        const tightness = 1 / (1 + candidate.boxArea * 50)
        score = overlapRatio * 4
          + (pointInBox(groupCenter, candidate.box) ? 1 : 0)
          + (blockCenterInside ? 0.5 : 0)
          + tightness * 0.5
      } else {
        const distance = boxDistance(groupCenter, candidate.box)
        if (distance <= 0.05) score = 0.3 - distance
      }
      if (score > bestScore) {
        bestScore = score
        best = candidate
      }
    }
    if (best === null || bestScore < 0) continue
    const list = assigned.get(best.index)
    if (list === undefined) assigned.set(best.index, [group])
    else list.push(group)
  }

  return blocks.map((block, index) => {
    const baseBbox = [...block.bbox]
    if (block.type === 'image') return { ...block, bbox: baseBbox, text: '' }
    const own = assigned.get(index)
    if (own === undefined || own.length === 0) return { ...block, bbox: baseBbox }
    const blockLines = own
      .flatMap(group => group.lines)
      .sort((a, b) => a.cy - b.cy || a.cx - b.cx)
    const text = blockLines.map(line => line.text).join('\n')
    const bbox = unionBox(blockLines.map(line => line.bbox))
    return { ...block, bbox, text }
  })
}

function joinLineItems(items) {
  let text = ''
  for (const item of items) {
    const part = item.text.replace(/\s+/g, ' ').trim()
    if (part === '') continue
    if (text === '') {
      text = part
      continue
    }
    const noSpace = /[-‐‑‒–—/(\[{]$/.test(text)
      || /^[,.;:!?%)\]}'’]/.test(part)
    text += noSpace ? part : ` ${part}`
  }
  return text.replace(/[ \t]+/g, ' ').trim()
}
