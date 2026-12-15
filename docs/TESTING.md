# Testing and verification

## Commands

```sh
npm test
npm run check
npm run bench
```

`npm test` uses Node's built-in test runner with in-process isolation so it does not need to spawn test workers:

```sh
node --test --test-isolation=none
```

`npm run check` validates the installable bundle shape: manifest, patch row, locale metadata, icon, generated client artifact, and required docs.

`npm run bench` prints a Node-canvas single-page breakdown for page lookup, canvas render, native-text extraction, display JPEG encode, downscaled vision JPEG encode, and Host post-processing. It deliberately cannot measure the model call; use the installed plugin's Host log for `visionCallMs`.

## Fixtures

The PDF fixtures are generated on the fly in tests by `test/helpers/fixtures.js`:

- **Single-column paper**: title, section heading, two body paragraphs, a figure, a separate figure caption, a small table, a display formula, and a footer, across two pages.
- **Two-column paper**: a full-width title, left-column heading + three paragraphs, right-column heading + paragraph, a figure and caption. Column blocks have distinct text so cross-column leakage is detectable.
- **Scanned/image-only page**: page 1 of the single-column paper is rendered to a JPEG with `@napi-rs/canvas` through PDF.js and embedded as a full-page image in a new PDF with no text operators. It is a genuine no-text-layer page for the native-text branch.

Native text is extracted from these real PDFs with PDF.js's Node build; the browser client uses the same normalization function (`nativeItemsFromTextContent`) on the same PDF.js text items.

## Coverage matrix

| Requirement | Automated coverage |
|---|---|
| Single-column layout, paragraphs/figure/caption/table/formula separation | `test/vision.test.js` single-column test; `test/layout.test.js` merge tests |
| Two-column reading order and no cross-column merge | `test/vision.test.js` two-column test; `test/layout.test.js` synthetic two-column merge |
| Scanned PDF uses vision text, no native-text claim | `test/vision.test.js` scanned fixture test with zero native items and `vision-ocr` mode |
| `deepseek-flash` only, account first then API key | `test/vision.test.js` account, signed-out API-key, missing key, and no-route tests |
| Explicit failure when images are unsupported; no fallback | `test/vision.test.js` account route with `inputModalities: ['text']` |
| Native text is not sent to the vision model | `test/vision.test.js` asserts vision messages do not contain page prose |
| Only the clicked block is sent for translation | `test/translate.test.js` asserts messages contain exactly one text block equal to the block |
| Translation uses current default chat model, not fixed vision model | `test/translate.test.js` checks provider/model and model-switch invalidation |
| Translation prompt requires Markdown/LaTeX and preserves formulas/terms | `test/translate.test.js` asserts the system prompt directives |
| Old translation prompt versions are not reused | `test/translate.test.js` rewrites a cached record to `translate-v1` and expects a fresh call |
| Repeat click/cache behavior | `test/translate.test.js` Host cache; `test/client-libs.test.js` click-toggle and client cache-key helpers |
| Markdown paragraphs/lists/emphasis/code/tables and KaTeX math | `test/client-libs.test.js` renders representative translated Markdown and checks `katex` / `katex-display` output |
| Markdown sanitization and math delimiters | `test/client-libs.test.js` checks raw HTML escaping, image suppression, unsafe-link dropping, `\(...\)`/`\[...\]` conversion, and literal dollars inside code |
| One-click copy | `test/client-libs.test.js` checks Clipboard API use and explicit failure when no fallback exists; the bubble button is wired to that helper and included in the generated bundle |
| Images never translate | `test/translate.test.js` image and formula rejections before any model call |
| File/page/block cache separation | `test/vision.test.js` and `test/translate.test.js` |
| Force/re-recognize | `test/vision.test.js` force call bypasses cache |
| Malformed vision JSON, empty blocks, bad requests, model failures | `test/layout.test.js`, `test/vision.test.js`, `test/routes.test.js`, `test/translate.test.js` |
| Zoom/scroll coordinate alignment | `test/client-libs.test.js`: percentage blocks, bubble flip/clamp, zoom scaling, and native coordinate normalization |
| Vision input size cap (1400px longest edge, aspect preserved) | `test/client-libs.test.js` image dimension tests |
| Compact native-page prompt (no text field) and scanned-page text request | `test/layout.test.js` prompt test; `test/vision.test.js` checks the actual prompt sent |
| Vision reasoning effort default `off` | `test/vision.test.js` asserts the stream request carries `reasoningEffort: 'off'` and the layout metadata records it; cache lookup is also separated by effort |
| Stream observability (`firstChunkMs`, `reasoningChars`, `visibleChars`) | `test/vision.test.js` feeds a fake reasoning-delta and asserts the timing log/result fields |
| Recognition queue prioritizes current page, stays within ±1 page, concurrency 1 | `test/client-libs.test.js` schedule tests; runtime scheduling in `ReaderOverlay.jsx` |
| Native-line bbox refinement / next-paragraph overreach correction | `test/layout.test.js` new paragraph-group bbox test; single/ two-column fixture tests |
| Per-phase timing logging | `test/vision.test.js` asserts `result.timings` and the Host log contain `visionCallMs`; browser timing logs are code-reviewed and await browser verification |
| Bundle install shape / metadata / locales / icon | `test/package.test.js` + `scripts/check-package.mjs` |

## Verification boundaries

- The automated tests do **not** call the real DeepSeek API; model calls are exercised through a fake `ctx.llm.stream()` that records requests and yields chunks. This verifies the plugin's call shape, provider/model selection, prompt text, message contents, and error handling without consuming the user's quota.
- `marked`, `marked-katex-extension`, and `katex` are build-time dependencies bundled into `client.js`; KaTeX fonts are embedded as data URLs in the bundled stylesheet, so rendering does not use a CDN or extra network requests. DSH's own Markdown primitives are not a shared module available to plugins, so the bundle carries its own renderer.
- A standalone headless Edge check of the same `renderMarkdown` + embedded KaTeX CSS in a Shadow DOM confirmed that inline/display math typeset, KaTeX fonts load, a light-DOM `.katex` element remains on the page's own font (no style leak), and the bubble has no horizontal overflow. The full DSH click-through remains a manual smoke test.
- The PDF.js rendering to canvas in tests is Node-side (via `@napi-rs/canvas`), not the browser DOM. The browser bundle is static-checked and registered in the live DSH client; actual browser PDF.js worker/canvas rendering and pointer interactions were not driven by an automated browser-control tool in this environment.
- The live DSH installation is checked through `plugin_manager` and `cordis_inspect`: plugin row active, Host route registration, and Client slots occupied. This does not replace a visual check in the page.
- Recommended manual smoke test on the running GUI: open **Paper reader**, upload `test/fixtures/single-column.pdf`, `double-column.pdf`, or `scanned.pdf` (regenerate with `npm run fixtures`) or a real paper, wait for a page to recognize, click a heading/paragraph twice, zoom to 150–200%, scroll across pages, and confirm highlights and the translation bubble stay on the source block. Also check a scanned PDF and a page with figures/tables.
- The reader can be opened from the sidebar footer action or from the paper icon in a session header. If the footer action is crowded by another plugin, verify the header icon still opens the overlay.
- Scroll-position restoration on reopen, zoom-anchor preservation, and the bubble-overlap dismissal are implemented and pass static checks, but need the same manual browser verification because no automated browser control is available.
