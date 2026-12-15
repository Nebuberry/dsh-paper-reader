/** Client-side translation toggle and cache-key helpers. */

/**
 * Clicking a block starts its translation; clicking the same block again
 * collapses it. A different block replaces the active target.
 *
 * @param {{page: number, blockId: string} | null} current
 * @param {number} page
 * @param {string} blockId
 * @returns {{page: number, blockId: string} | null}
 */
export function nextTranslationTarget(current, page, blockId) {
  if (current !== null && current !== undefined
    && current.page === page && current.blockId === blockId) return null
  return { page, blockId }
}

/** Small stable browser-side hash used only for in-memory translation keys. */
export function hashText(text) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function translationCacheKey(page, block) {
  return `${page}:${block.id}:${hashText(block.text)}`
}
