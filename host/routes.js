/** Authenticated Fetch routes under `/api/paper-reader` and their handlers. */
import { CacheStore, SingleFlight } from './cache.js'
import { PaperReaderError, errorPayload } from './errors.js'
import { translationStatus, translateBlock } from './translate.js'
import { analyzePage, cachedLayout, visionStatus } from './vision.js'

export const API_PREFIX = '/api/paper-reader'

function jsonResponse(payload) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function ok(value) {
  return jsonResponse({ ok: true, value })
}

function fail(error) {
  return jsonResponse({ ok: false, error: errorPayload(error) })
}

async function readJsonBody(request) {
  let text
  try {
    text = await request.text()
  } catch (error) {
    throw new PaperReaderError(
      `无法读取请求体：${error instanceof Error ? error.message : String(error)}`,
      'BAD_REQUEST',
    )
  }
  if (text.trim() === '') return {}
  try {
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new PaperReaderError('请求体必须是 JSON 对象。', 'BAD_REQUEST')
    }
    return parsed
  } catch (error) {
    if (error instanceof PaperReaderError) throw error
    throw new PaperReaderError('请求体不是有效的 JSON。', 'BAD_REQUEST')
  }
}

/**
 * Build the route handlers plus the registered Fetch route definitions.
 * Tests call the handlers directly with plain objects, while the Host
 * registers the `routes` through `ctx.connection.fetch.register`.
 */
export function createPaperReaderRoutes(ctx, config, options = {}) {
  const cache = options.cache ?? new CacheStore(config.cacheDir)
  const singleFlight = options.singleFlight ?? new SingleFlight()

  const handlers = {
    status: async () => ({
      vision: await visionStatus(ctx, config),
      translation: translationStatus(ctx),
    }),
    layout: async body => {
      const layout = await cachedLayout(cache, body?.fileId, body?.page, config.visionReasoningEffort)
      return { cached: layout !== null, layout }
    },
    analyze: async body => analyzePage(ctx, config, cache, singleFlight, body ?? {}),
    translate: async body => translateBlock(ctx, config, cache, singleFlight, body ?? {}),
  }

  const routeFor = (name, handler) => ({
    path: `${API_PREFIX}/${name}`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async request => {
      try {
        const body = await readJsonBody(request)
        return ok(await handler(body))
      } catch (error) {
        return fail(error)
      }
    },
  })

  return {
    cache,
    singleFlight,
    handlers,
    routes: [
      routeFor('status', handlers.status),
      routeFor('layout', handlers.layout),
      routeFor('analyze-page', handlers.analyze),
      routeFor('translate', handlers.translate),
    ],
  }
}
