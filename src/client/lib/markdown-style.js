/** Scoped inside the translation shadow root; never touches the PDF overlay. */
export const MARKDOWN_CSS = `
:host {
  display: block;
  min-width: 0;
  color: inherit;
  font: inherit;
  line-height: inherit;
  white-space: normal;
  text-align: start;
}
.pr-md {
  color: inherit;
  font-size: inherit;
  line-height: 1.72;
  overflow-wrap: anywhere;
  word-break: break-word;
  white-space: normal;
}
.pr-md > :first-child { margin-top: 0; }
.pr-md > :last-child { margin-bottom: 0; }
.pr-md p { margin: 0 0 0.65em; }
.pr-md h1, .pr-md h2, .pr-md h3, .pr-md h4, .pr-md h5, .pr-md h6 {
  margin: 0.85em 0 0.45em;
  font-weight: 650;
  line-height: 1.35;
}
.pr-md h1 { font-size: 1.16em; }
.pr-md h2 { font-size: 1.08em; }
.pr-md h3, .pr-md h4, .pr-md h5, .pr-md h6 { font-size: 1em; }
.pr-md ul, .pr-md ol { margin: 0 0 0.65em; padding-left: 1.45em; }
.pr-md li { margin: 0.18em 0; }
.pr-md li > p { margin: 0 0 0.25em; }
.pr-md strong { font-weight: 650; }
.pr-md em { font-style: italic; }
.pr-md del { text-decoration: line-through; }
.pr-md a { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 2px; }
.pr-md code {
  padding: 0.08em 0.35em;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 0.92em;
}
.pr-md pre {
  margin: 0 0 0.65em;
  padding: 8px 10px;
  overflow-x: auto;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
  white-space: pre;
}
.pr-md pre code { padding: 0; background: transparent; }
.pr-md blockquote {
  margin: 0 0 0.65em;
  padding-left: 0.85em;
  border-left: 2px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
}
.pr-md hr { margin: 0.8em 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.pr-md table { width: 100%; margin: 0 0 0.65em; border-collapse: collapse; font-size: 0.94em; }
.pr-md th, .pr-md td { padding: 4px 6px; border: 1px solid var(--dsw-alias-border-l1); text-align: start; vertical-align: top; }
.pr-md th { background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); font-weight: 600; }
.pr-md input[type="checkbox"] { margin: 0 0.35em 0 0; vertical-align: -0.1em; }
.pr-md .katex { font-size: 1.06em; }
.pr-md .katex-display { margin: 0.55em 0; overflow-x: auto; overflow-y: hidden; padding: 2px 0; }
.pr-md .katex-error { color: var(--dsw-alias-state-error-primary); }
`
