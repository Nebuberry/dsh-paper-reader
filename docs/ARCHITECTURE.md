# Architecture

## Goals

`dsh-paper-trans` turns a local English PDF into a scrollable, lazily rendered reader, recognizes each visible page's visual layout with `deepseek-flash`, and translates only the content block the user clicks. Vision and translation are separate requests, separately cached, and separately authenticated:

- vision: DSH DeepSeek account route (`deepseek-account`) when signed in, otherwise the configured DeepSeek API-key route (`deepseek-official`); both call `deepseek-flash`;
- translation: DSH's current default chat model via `agentDefaultModel.currentSelection()`.

No credential is stored by the plugin and no third-party OCR/vision API is used. A route that cannot accept images produces an explicit error instead of a silent fallback.

## Process split

### Host half (`index.js`, `host/`)

The Host plugin declares `inject = ['llm', 'attachments', 'connection']` and registers four authenticated Fetch routes with `ctx.connection.fetch.register()`:

| Route | Request | Purpose |
|---|---|---|
| `POST /api/paper-reader/status` | `{}` | Report the effective vision route and current translation model without calling a model |
| `POST /api/paper-reader/layout` | `{fileId,page}` | Return a cached layout, if any |
| `POST /api/paper-reader/analyze-page` | `{fileId,page,image,nativeText,force?}` | Call `deepseek-flash` once, merge native text, cache, and return blocks |
| `POST /api/paper-reader/translate` | `{fileId,page,blockId,type,text,targetLang}` | Translate exactly one block with the current default chat model, cache, and return |

These routes are not public anonymous endpoints: Connection authenticates the owning browser before dispatch, and exact Fetch routes reject non-owner peers.

### Client half (`src/client/**` → `client.js`)

The browser module registers:

- a **Paper reader** action in `sidebar.footer.action` (wide label; icon-only in the collapsed rail);
- a compact paper icon in `conversation.session.header.utilities` that opens the same overlay, so the reader remains reachable if another plugin occupies the shared footer row;
- a frame-wide reader overlay in `shell.overlay`.

The overlay is always mounted so an opened PDF, zoom, scroll position, and in-memory translations survive closing and reopening. It only renders its tree while open. The scroll position is remembered in a ref and restored after the scroll container remounts; zoom changes capture the page-relative reading point at the viewport top and restore it after the page heights change. PDF.js and the PDF.js worker are bundled into `client.js`; the worker is installed as a same-origin blob URL and revoked with the plugin context.

## Data flow

1. **Open file**: read bytes, compute SHA-256 (`fileId`), load with PDF.js, read page 1 dimensions. Each file gets its own Host cache subtree and resets the in-memory page/translation state.
2. **Lazy page**: each page placeholder observes the scroll container (`rootMargin: 700px`). Only near pages acquire a canvas; far pages release the canvas bitmap.
3. **Render and extract**: render at up to 2.6× scale and at most 2400 px on either side; extract native text items from `getTextContent()` and normalize them against the scale-1 viewport. Measure page lookup, canvas render, and native-text extraction separately.
4. **Cache probe**: `POST /layout`. A hit becomes ready blocks immediately, without sending a page image.
5. **Recognition scheduler**: only pages within `currentPage ± 1` are eligible. A queue sorted by distance to the current page runs with concurrency 1; pages that scroll out of that window are dropped back to idle. This keeps the route responsive and avoids queueing a whole paper.
6. **Recognize**: on a miss, downscale the page canvas to a longest edge of 1400 px and encode it as JPEG 0.85, then send it with normalized native text items. Host saves the image via `ctx.attachments.saveImage()`, checks the route's image capability, calls `deepseek-flash` with `visionReasoningEffort` (default `off`; DSH serializes this as `thinking: { type: "disabled" }`), parses JSON, merges native text where the page has enough native characters, and writes the layout cache.
7. **Interact**: overlay buttons use the returned 0..1 bboxes. A click starts translation of that block only; the same block again collapses the bubble.
8. **Translate**: Host reads the default model, sends one text block to `ctx.llm.stream()`, stores the translation Markdown under a content/model/prompt-version-specific key, and returns it. The browser also keeps an in-memory map for instant repeat clicks.

## Block model

```json
{
  "id": "p3-b7",
  "page": 3,
  "type": "paragraph",
  "text": "...",
  "bbox": [0.08, 0.23, 0.47, 0.36],
  "reading_order": 7,
  "translatable": true
}
```

- `bbox` is `[x0, y0, x1, y1]`, normalized to the full page's top-left, in `0..1`.
- `id` is assigned by the Host after sorting by reading order (`p{page}-b{rank}`); model IDs are ignored.
- `reading_order` is renumbered 1..N.
- Allowed types: `title`, `paragraph`, `image`, `caption`, `table`, `formula`, `list`, `reference`, `header`, `footer`, `other`.
- Only `title`, `paragraph`, `caption`, `list`, `table` with non-empty text are clickable; `image`, `formula`, references, headers, and footers are never translated.

## Vision prompt

The prompt is a compact single-page JSON instruction (about half the previous character count). It tells the model to:

- segment titles, every natural paragraph, every figure/photo/chart, every caption, table, display formula, and list;
- never merge figures with captions or prose, and never merge two paragraphs;
- read two-column pages by finishing the left column before the right, with full-width elements at their vertical positions;
- return `bbox` in 0..1000 and stable reading order;
- return only `id`, `type`, `bbox`, and `reading_order` on pages with a usable native text layer; no `text` field is requested there because the Host merges native text locally;
- include `text` on scanned/image-only pages, because the vision model is the only text source there and removing it would break click-to-translate.

The Host still keeps any non-empty model text as a fallback when a block receives no native paragraph group, which covers text embedded in graphics.

## Native-text merge

The Host first builds physical text lines, then paragraph-sized line groups:

1. **Lines**: items with similar vertical centers and a small horizontal gap are joined; a large horizontal gap (for example across two columns) never joins.
2. **Groups**: a line joins an existing group only when its horizontal overlap is at least 30% and the vertical gap is within an adaptive paragraph threshold. The threshold uses the lower quartile of nearest-line gaps plus the median line height, so normal leading joins lines but a heading-to-paragraph or paragraph-to-paragraph gap does not. Each group has a native bbox and exact native text.
3. **Group-to-block match**: each group scores every non-image visual block by group-area overlap ratio, whether either center lies inside the other, and a small tightness bonus; a small distance fallback handles near misses.
4. **Refinement**: for each block that receives groups, its final text is the union of those groups' lines sorted top-to-bottom/left-to-right, and its final **bbox is the union of those native line boxes**. Blocks with no native group keep the visual bbox and any model text.

This is what fixes the highlight errors: a visual box that cuts off a paragraph's last line no longer drops that line (the whole native group is matched and its lines rebuild the bbox), and a visual box that reaches into the next paragraph no longer claims those lines (the next paragraph forms a separate group and matches its own block). Scanned pages and blocks with no native text fall back to the visual bbox.

## Coordinate mapping

- Native text:
  - compose the PDF.js viewport matrix with the item matrix;
  - baseline `(x, y)` from the composed matrix, font height from `hypot(tx[2], tx[3])`, width from `item.width × viewport.scale`;
  - divide by the scale-1 page dimensions and clamp to `[0,1]`.
- Vision: prompt returns `0..1000`; Host divides by 1000 (or accepts an already-normalized `0..1` box) and validates a positive rectangle.
- Overlay: each block uses percentage `left/top/width/height` inside the page card. The card has an explicit pixel width (`fitWidth × zoom`) and `aspect-ratio`; canvas, overlay, and blocks all share that rectangle.
- Zoom: only card width changes. Percentages stay correct with no recalculation.
- Scroll: blocks are local to the card; no scroll offset is involved.
- Bubble: converted from bbox to page-local pixels. It opens below when the block's bottom is above 56% of the page and above otherwise. It is clamped horizontally to the card's width.
- Bubble overlap: the nearby bubble can cover adjacent blocks by design. Clicking the source block again, the bubble close button, `Esc`, or the transparent page background dismisses it so the covered blocks become clickable.

## Translation rendering

- The Host translation prompt is versioned (`TRANSLATION_PROMPT_VERSION`, currently `translate-v2`) and requires valid Markdown with LaTeX math (`$...$` / `$$...$$`), preserved terms, abbreviations, units, formulas, citations, and figure/table references.
- The Client renders that text with `marked` + `marked-katex-extension` + `katex`, also accepting `\(...\)` and `\[...\]`. Fenced code and inline code keep their literal contents; raw HTML is escaped, Markdown images are dropped, links are restricted to `http(s)`/`mailto`, and KaTeX runs with `trust: false`.
- The rendered HTML is mounted inside a Shadow DOM attached to the bubble body. The bundled KaTeX CSS/fonts and translation typography therefore cannot affect the PDF canvas, the transparent block overlay, or page coordinates.
- The bubble header exposes a copy button with a transient copied/check state. It copies the translation Markdown source, preserving TeX formulas exactly.
- Translation cache records remain `{translation: string}`; only the prompt version and key change. Old `translate-v1` records are ignored and re-translated once into `translate-v2`.

## Caching

Default root: `$DSH_HOME/paper-reader-cache`; overridable with `cacheDir`.

```text
layout/v1/<fileId>/page-<page>-layout-v2-<effort>.json
translation/v1/<fileId>/<sha256-key>.json
```

- Layout key: file, page, prompt version (`LAYOUT_PROMPT_VERSION`, currently `layout-v2`), and `visionReasoningEffort`. Changing reasoning effort cannot silently reuse another effort's layout.
- Translation key material: `fileId | page | blockId | type | sha256(source text) | target language | translation prompt version (`translate-v2`) | provider | model`. The cached record must also carry the current `promptVersion`.
- Writes are temp-file + rename; reads treat missing, malformed, or mismatched entries as misses.
- `SingleFlight` merges concurrent identical Host work.
- `force: true` on analyze bypasses the layout read and overwrites on success. Failed calls are never cached.

## Timing instrumentation

`analyzePage` returns `timings` and logs `paper-reader: page N layout timing` with:

- `cacheReadMs`, `routeResolveMs`, `attachmentSaveMs`, `visionCallMs`, `postProcessMs`, `cacheWriteMs`, `totalMs`;
- `mode`, `reasoningEffort`, `maxTokens`, `promptChars`, `outputChars`, `blocks`, `nativeItems`, `nativeChars`, `pageImage`, and `usage`.
- `stream`: first-chunk latency (`firstChunkMs`), first reasoning / first visible text latency (`firstReasoningMs`, `firstTextMs`), `reasoningChars`, `visibleChars`, stream total (`totalMs`), and `chunks`. This distinguishes TTFT/thinking from visible output generation without changing the request.

The browser logs `[paper-reader] page N timing` with the client-side split: `queuedMs`, `pageLookupMs`, `canvasRenderMs`, `nativeTextMs`, `cacheProbeMs`, `imageEncodeMs`, `analyzeRequestMs`, `clientTotalMs`, `renderScale`, vision image dimensions, and the nested Host timings. These logs make the dominant phase visible without changing the normal UX.

## Route selection and explicit failure

`resolveVisionRoute()` checks, in order:

1. with `auto`, the account route if registered and `deepseekAccount.getState().status === 'credential-stored'`, otherwise the API-key route if registered and its key is configured (best-effort credential-store check);
2. if an explicit provider is configured, that provider only;
3. the route must resolve `deepseek-flash` and declare `inputModalities` containing `image`.

If an account route is signed in but cannot accept images, the request fails with `VISION_IMAGE_UNSUPPORTED`; it does not fall through to the API-key route. If no route has credentials, it fails with `VISION_AUTH_REQUIRED` (or `VISION_UNAVAILABLE` when nothing is registered). The chosen provider, model, and auth kind are returned with every successful layout and shown in the reader footer.

## Error handling

Host errors use `PaperReaderError` with a stable `code` and technical `message`. Routes turn every error into `{ ok: false, error: { code, message, details? } }` without throwing out of the Fetch handler. The Client maps stable codes to localized messages and only falls back to the Host message for unknown codes.

## Client state

- `ReaderOverlay`: file/document, zoom, current page, status, per-page layout states, active translation, translation cache ref, in-flight job tokens.
- `PdfPage`: lazy visibility, canvas reference, page data reference, local render error, and the copy-button state; receives layout and active translation from the parent.
- `MarkdownTranslation`: renders translation HTML into a bubble-local Shadow DOM with the bundled KaTeX CSS and `MARKDOWN_CSS`.
- `readerStore`: tiny module-level store shared by the sidebar action and the overlay.
- Pure helpers in `src/client/lib/`: geometry, native text conversion, click toggle/cache keys, Markdown/KaTeX rendering and sanitization, clipboard fallback, and error-code localization. These are directly unit-tested without a browser.

## Trust and data boundaries

- No credentials are read, stored, or logged by the plugin; DSH owns account/API-key resolution.
- Only the rendered page image + instruction prompt are sent to the vision route.
- Only the clicked block's text is sent to the translation route.
- Markdown translation output is treated as untrusted presentation: raw HTML is escaped, links are restricted, images are not loaded, and KaTeX trusted commands are disabled.
- Page images sent for recognition are stored through DSH's attachment service (content-addressed); the plugin's own cache stores JSON only.
- No document data leaves the machine except the model requests above.
