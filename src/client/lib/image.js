/** Vision input sizing. Display rendering may stay high-resolution. */

/** Longest edge of the page image sent to deepseek-flash. */
export const VISION_IMAGE_MAX_SIDE = 1400
export const VISION_IMAGE_QUALITY = 0.85

/**
 * Compute the encoded page-image size while preserving the page aspect ratio.
 * The returned `scale` is 1 when the source is already small enough.
 */
export function visionImageDimensions(width, height, maxSide = VISION_IMAGE_MAX_SIDE) {
  const sourceWidth = Math.max(1, Number(width) || 1)
  const sourceHeight = Math.max(1, Number(height) || 1)
  const longest = Math.max(sourceWidth, sourceHeight)
  const scale = longest > maxSide ? maxSide / longest : 1
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
    scale,
  }
}
