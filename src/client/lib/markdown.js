/**
 * Safe Markdown + KaTeX rendering for translated blocks.
 *
 * The renderer runs in the browser and in Node tests. Raw HTML is escaped,
 * remote images are dropped, links are restricted to http(s)/mailto, and
 * KaTeX runs with its default untrusted-command policy. The output is placed
 * inside a shadow root by MarkdownTranslation, so KaTeX's stylesheet and our
 * typography rules cannot leak into the PDF page overlay.
 */
import { Marked } from 'marked'
import markedKatex from 'marked-katex-extension'

const HTML_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => HTML_ESCAPE[character])
}

function safeLinkHref(href) {
  const value = String(href ?? '').trim()
  if (/[\u0000-\u001f\u007f]/.test(value)) return null
  return /^(?:https?:|mailto:)/i.test(value) ? value : null
}

function normalizeMathDelimiters(source) {
  const input = String(source ?? '')
  let output = ''
  let index = 0
  let fence = null
  while (index < input.length) {
    if (index === 0 || input[index - 1] === '\n') {
      const lineEnd = input.indexOf('\n', index)
      const end = lineEnd === -1 ? input.length : lineEnd
      const line = input.slice(index, end)
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
      if (fence !== null) {
        if (marker !== null && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null
        output += line + (lineEnd === -1 ? '' : '\n')
        index = end + (lineEnd === -1 ? 0 : 1)
        continue
      }
      if (marker !== null) {
        fence = marker[1]
        output += line + (lineEnd === -1 ? '' : '\n')
        index = end + (lineEnd === -1 ? 0 : 1)
        continue
      }
    }
    if (fence !== null) {
      output += input[index]
      index += 1
      continue
    }
    if (input[index] === '`') {
      let run = 1
      while (input[index + run] === '`') run += 1
      const close = input.indexOf('`'.repeat(run), index + run)
      if (close !== -1) {
        output += input.slice(index, close + run)
        index = close + run
        continue
      }
    }
    if (input[index] === '$' && input[index + 1] === '$') {
      const close = input.indexOf('$$', index + 2)
      if (close !== -1) {
        output += `$$${input.slice(index + 2, close).replace(/\r?\n/g, ' ')}$$`
        index = close + 2
        continue
      }
    }
    if (input[index] === '\\' && (input[index + 1] === '(' || input[index + 1] === '[')) {
      let preceding = 0
      for (let cursor = index - 1; cursor >= 0 && input[cursor] === '\\'; cursor -= 1) preceding += 1
      if (preceding % 2 === 0) {
        const closeSequence = input[index + 1] === '(' ? '\\)' : '\\]'
        const close = input.indexOf(closeSequence, index + 2)
        if (close !== -1) {
          const body = input.slice(index + 2, close).replace(/\r?\n/g, ' ')
          output += input[index + 1] === '(' ? `$${body}$` : `$$${body}$$`
          index = close + 2
          continue
        }
      }
    }
    output += input[index]
    index += 1
  }
  return output
}

const renderer = {
  html(token) {
    return escapeHtml(token.text)
  },
  image(token) {
    return escapeHtml(token.text)
  },
  link(token) {
    const label = this.parser.parseInline(token.tokens ?? [])
    const href = safeLinkHref(token.href)
    if (href === null) return label
    const title = typeof token.title === 'string' && token.title !== ''
      ? ` title="${escapeHtml(token.title)}"`
      : ''
    return `<a href="${escapeHtml(href)}"${title} target="_blank" rel="noopener noreferrer">${label}</a>`
  },
}

const markdown = new Marked()
markdown.use(markedKatex({
  throwOnError: false,
  strict: 'ignore',
  trust: false,
  nonStandard: true,
}))
markdown.use({ gfm: true, breaks: false, renderer })

/**
 * Render translation Markdown to a safe HTML string.
 *
 * Supports standard Markdown plus `$...$`, `$$...$$`, `\(...\)`, and
 * `\[...\]` math delimiters. Malformed Markdown falls back to escaped text.
 */
export function renderMarkdown(source) {
  const text = String(source ?? '')
  if (text.trim() === '') return ''
  try {
    return markdown.parse(normalizeMathDelimiters(text), { async: false })
  } catch {
    return `<p>${escapeHtml(text)}</p>`
  }
}

export { normalizeMathDelimiters }
