/** Recognition scheduling primitives. */

/** Recognize the current page and at most one page on either side. */
export const RECOGNITION_RADIUS = 1

/** One model call at a time keeps the route responsive and avoids throttling. */
export const LAYOUT_CONCURRENCY = 1

export function withinRecognitionWindow(pageNum, currentPage, radius = RECOGNITION_RADIUS) {
  return Math.abs(pageNum - currentPage) <= radius
}

/** Closest page to the reader's current page wins; ties keep enqueue order. */
export function compareLayoutJobs(a, b, currentPage) {
  const distance = Math.abs(a.pageNum - currentPage) - Math.abs(b.pageNum - currentPage)
  if (distance !== 0) return distance
  return (a.sequence ?? 0) - (b.sequence ?? 0)
}
