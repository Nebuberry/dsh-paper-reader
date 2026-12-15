/** Pure native PDF text -> normalized item conversion. */
import { clamp } from './geometry.js'

/** PDF.js Util.transform equivalent; both arguments are [a,b,c,d,e,f]. */
export function applyTransform(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ]
}

/**
 * Convert PDF.js text-content items into the compact structure the Host
 * merges into deepseek-flash's visual regions.
 *
 * @param {readonly object[]} items PDF.js getTextContent().items
 * @param {{width: number, height: number, scale: number, transform: number[]}} viewport
 * @returns {{items: {text: string, bbox: number[]}[], charCount: number}}
 */
export function nativeItemsFromTextContent(items, viewport) {
  const result = []
  let charCount = 0
  if (!Array.isArray(items) || viewport === null || typeof viewport !== 'object') {
    return { items: result, charCount }
  }
  const width = Number(viewport.width)
  const height = Number(viewport.height)
  const scale = Number(viewport.scale)
  if (!(width > 0) || !(height > 0) || !(scale > 0) || !Array.isArray(viewport.transform)) {
    return { items: result, charCount }
  }
  for (const item of items) {
    if (result.length >= 12_000) break
    if (item === null || typeof item !== 'object' || typeof item.str !== 'string') continue
    const text = item.str
    if (text.trim() === '') continue
    if (!Array.isArray(item.transform) || item.transform.length !== 6) continue
    const tx = applyTransform(viewport.transform, item.transform)
    if (tx.some(number => !Number.isFinite(number))) continue
    const fontHeight = Math.hypot(tx[2], tx[3])
    const itemWidth = Number(item.width) * scale
    if (!(fontHeight > 0) || !Number.isFinite(itemWidth) || itemWidth <= 0) continue
    const x0 = tx[4] / width
    const x1 = (tx[4] + itemWidth) / width
    const y0 = (tx[5] - fontHeight) / height
    const y1 = (tx[5] + fontHeight * 0.18) / height
    const bbox = [clamp(x0, 0, 1), clamp(y0, 0, 1), clamp(x1, 0, 1), clamp(y1, 0, 1)]
    if (bbox[2] - bbox[0] <= 0 || bbox[3] - bbox[1] <= 0) continue
    result.push({ text, bbox })
    charCount += text.replace(/\s+/g, '').length
  }
  return { items: result, charCount }
}
