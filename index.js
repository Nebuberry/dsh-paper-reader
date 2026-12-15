/**
 * DSH paper reader (Host half).
 *
 * Registers authenticated Fetch routes under /api/paper-reader:
 *   - status: which deepseek-flash route and translation model are available
 *   - layout: read a cached page layout
 *   - analyze-page: render one page with deepseek-flash and normalize blocks
 *   - translate: translate exactly one clicked content block
 *
 * Vision and translation are deliberately separate calls. Vision always uses
 * the official deepseek-flash model through DSH's own DeepSeek routes; the
 * plugin never stores credentials, never calls a third-party OCR service, and
 * never silently falls back to a different model or authentication route.
 */
import { resolveConfig } from './host/config.js'
import { createPaperReaderRoutes } from './host/routes.js'
import { VISION_MODEL } from './host/layout.js'

export const name = 'dsh-paper-reader'

/** Host services required to use DSH's own model and attachment plumbing. */
export const inject = ['llm', 'attachments', 'connection']

/**
 * @param {object} ctx Cordis Host context.
 * @param {Record<string, unknown>} [rawConfig]
 */
export function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig)
  const { routes, cache } = createPaperReaderRoutes(ctx, config)
  for (const route of routes) {
    ctx.effect(
      () => ctx.connection.fetch.register(route),
      `paper-reader: ${route.path}`,
    )
  }
  ctx.logger?.info?.(
    `dsh-paper-reader: routes ready · vision ${VISION_MODEL} via ${config.visionProvider} · translation uses the current default chat model · cache ${cache.root}`,
  )

}
