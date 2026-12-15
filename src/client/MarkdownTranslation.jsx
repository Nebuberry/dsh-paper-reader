import React from 'react'
import { KATEX_CSS } from 'virtual:katex-css'
import { MARKDOWN_CSS } from './lib/markdown-style.js'
import { renderMarkdown } from './lib/markdown.js'

const SHADOW_CSS = `${KATEX_CSS}\n${MARKDOWN_CSS}`

/**
 * Renders translated Markdown inside a shadow root. The PDF canvas and its
 * transparent block overlay stay in the light DOM, so Markdown/KaTeX styles
 * cannot change their layout or coordinates.
 */
export function MarkdownTranslation({ text }) {
  const hostRef = React.useRef(null)
  const html = React.useMemo(() => renderMarkdown(text), [text])

  React.useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${SHADOW_CSS}</style><div class="pr-md">${html}</div>`
  }, [html])

  return <div ref={hostRef} className="pr-md-host" lang="zh-CN" />
}
