/**
 * Copy text with the async Clipboard API, falling back to execCommand for
 * browsers or permission states where writeText is unavailable.
 */
export async function copyText(text, clipboard = globalThis.navigator?.clipboard) {
  const value = String(text ?? '')
  if (typeof clipboard?.writeText === 'function') {
    try {
      await clipboard.writeText(value)
      return true
    } catch {
      // Fall through to the DOM-based copy path.
    }
  }
  if (typeof document === 'undefined') return false
  const area = document.createElement('textarea')
  area.value = value
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  try {
    area.select()
    return document.execCommand('copy') === true
  } catch {
    return false
  } finally {
    area.remove()
  }
}
