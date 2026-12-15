/**
 * Coordinate helpers shared by the reader overlay.
 *
 * PDF.js normalizes text coordinates to 0..1 relative to the page viewport;
 * deepseek-flash returns normalized bboxes that the Host converts to 0..1.
 * The overlay positions every content block with percentages inside the page
 * wrapper, so zooming or scrolling never requires recomputing or translating
 * block coordinates.
 */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** CSS for a content block. Percentages keep it glued to the page rectangle. */
export function blockStyle(bbox) {
  const [x0, y0, x1, y1] = bbox
  return {
    left: `${(x0 * 100).toFixed(4)}%`,
    top: `${(y0 * 100).toFixed(4)}%`,
    width: `${((x1 - x0) * 100).toFixed(4)}%`,
    height: `${((y1 - y0) * 100).toFixed(4)}%`,
  }
}

/**
 * Place a translation bubble near its source block in page pixels.
 * The bubble stays inside the page horizontally and opens below or above
 * depending on the block's vertical position.
 */
export function bubbleStyle(bbox, pageWidthPx, pageHeightPx) {
  const width = Math.min(460, Math.max(80, pageWidthPx - 24))
  const maxLeft = Math.max(8, pageWidthPx - width - 8)
  const centerX = (bbox[0] + bbox[2]) / 2
  const rawLeft = centerX < 0.5
    ? bbox[0] * pageWidthPx
    : bbox[2] * pageWidthPx - width
  const left = clamp(rawLeft, 8, maxLeft)
  const maxHeight = Math.max(96, Math.min(320, pageHeightPx * 0.42))
  const style = {
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(maxHeight)}px`,
  }
  if (bbox[3] < 0.56) {
    style.top = `${Math.round(bbox[3] * pageHeightPx + 8)}px`
  } else {
    style.bottom = `${Math.round((1 - bbox[1]) * pageHeightPx + 8)}px`
  }
  return style
}

/**
 * Page width at zoom 1: fit the available column, with a comfortable maximum
 * for readability and a sensible floor for narrow windows.
 */
export function fittedPageWidth(availableWidth) {
  return Math.max(200, Math.min(920, availableWidth - 48))
}
