/** Vision route selection and single-page deepseek-flash layout recognition. */
import { CacheStore, isFileId, SingleFlight } from './cache.js'
import { PaperReaderError, authRequiredError, toPaperReaderError } from './errors.js'
import {
  LAYOUT_PROMPT_VERSION,
  VISION_MODEL,
  buildLayoutPrompt,
  countNativeChars,
  mergeNativeText,
  parseLayoutResponse,
} from './layout.js'
import { streamModelText } from './llm.js'

const ACCOUNT_PROVIDER = 'deepseek-account'
const API_KEY_PROVIDER = 'deepseek-official'
const IMAGE_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

function ms(value) {
  return Math.round(value * 10) / 10
}

function logTiming(ctx, page, timings, label = 'layout timing') {
  ctx.logger?.info?.(`paper-reader: page ${page} ${label} ${JSON.stringify(timings)}`)
}

/**
 * Best-effort, store-only check for an API key. It never sends the key and
 * never treats an unknown answer as "configured"; the actual request keeps
 * its own explicit authentication error.
 */
async function apiKeyConfigured(ctx) {
  const auth = ctx.get?.('deepseekAuth')
  if (auth === undefined || typeof auth.candidates !== 'function') return undefined
  try {
    const candidates = auth.candidates({
      consumer: 'dsh-paper-reader',
      accepts: ['api-key'],
      route: API_KEY_PROVIDER,
      destination: { path: '/models' },
    })
    for (const candidate of candidates) {
      if (candidate !== null && typeof candidate === 'object' && !('unresolved' in candidate)
        && typeof candidate.configured === 'function') {
        return await candidate.configured()
      }
    }
  } catch {
    return undefined
  }
  return undefined
}

/**
 * Choose the concrete vision route.
 *
 * `auto` prefers the signed-in DeepSeek account route and uses the configured
 * DeepSeek API-key route only when the account is unavailable. The selected
 * provider is returned to the Client so the authentication actually used is
 * always visible. An account route that is signed in but cannot accept images
 * fails instead of silently switching routes or models.
 *
 * @param {object} ctx
 * @param {{visionProvider: string}} config
 * @param {{signal?: AbortSignal, checkModel?: boolean}} [options]
 */
export async function resolveVisionRoute(ctx, config, options = {}) {
  const { signal, checkModel = true } = options
  const requested = config.visionProvider
  const candidates = requested === 'auto'
    ? [ACCOUNT_PROVIDER, API_KEY_PROVIDER]
    : [requested]
  const providerIds = new Set(ctx.llm.listProviders().map(provider => provider.id))
  const reasons = []
  let sawRegisteredRoute = false

  for (const provider of candidates) {
    if (!providerIds.has(provider)) {
      reasons.push(`${provider} 路由未注册`)
      continue
    }
    sawRegisteredRoute = true

    if (provider === ACCOUNT_PROVIDER) {
      let state
      try {
        state = await ctx.get?.('deepseekAccount')?.getState?.()
      } catch {
        state = undefined
      }
      if (state?.status !== 'credential-stored') {
        reasons.push('DeepSeek 账号未登录')
        if (requested !== 'auto') {
          throw authRequiredError(
            'DeepSeek 账号未登录。请先在 DSH 账号设置中登录 DeepSeek 账号；插件不会改用其他模型或 OCR。',
            { provider, model: VISION_MODEL },
          )
        }
        continue
      }
    }

    if (provider === API_KEY_PROVIDER) {
      const configured = await apiKeyConfigured(ctx)
      if (configured === false) {
        reasons.push('DeepSeek API Key 未配置')
        if (requested !== 'auto') {
          throw authRequiredError(
            'DeepSeek API Key 未配置。请先在 DSH 设置中配置 API Key；插件不会改用其他模型或 OCR。',
            { provider, model: VISION_MODEL },
          )
        }
        continue
      }
    }

    if (checkModel) {
      let info
      try {
        info = await ctx.llm.resolveModelInfo(provider, VISION_MODEL, signal)
      } catch (error) {
        if (signal?.aborted === true) {
          throw new PaperReaderError(
            '查询 deepseek-flash 模型能力超时。',
            'VISION_TIMEOUT',
            { provider, model: VISION_MODEL },
          )
        }
        throw new PaperReaderError(
          `无法确认 ${provider}/${VISION_MODEL} 的模型能力：${error instanceof Error ? error.message : String(error)}`,
          'VISION_CAPABILITY_FAILED',
          { provider, model: VISION_MODEL },
        )
      }
      if (info?.inputModalities?.includes('image') !== true) {
        throw new PaperReaderError(
          `路由 ${provider}/${VISION_MODEL} 未声明图片输入能力（inputModalities=${JSON.stringify(info?.inputModalities ?? [])}）。DSH 当前该路由不能接收页图，插件不会静默降级为文本识别或改用其他模型。`,
          'VISION_IMAGE_UNSUPPORTED',
          { provider, model: VISION_MODEL, inputModalities: info?.inputModalities ?? [] },
        )
      }
    }

    return {
      provider,
      model: VISION_MODEL,
      authKind: provider === ACCOUNT_PROVIDER ? 'account' : 'api-key',
    }
  }

  if (sawRegisteredRoute) {
    throw authRequiredError(
      `没有可用的 deepseek-flash 视觉路由：${reasons.join('；')}。请登录 DeepSeek 账号或配置 DeepSeek API Key。`,
      { reasons },
    )
  }
  throw new PaperReaderError(
    `没有注册可用的 deepseek-flash 路由（${ACCOUNT_PROVIDER} 或 ${API_KEY_PROVIDER}）。请启用并登录 DeepSeek 账号，或配置 DeepSeek API Key。`,
    'VISION_UNAVAILABLE',
    { reasons },
  )
}

/** Non-throwing status for the reader UI. */
export async function visionStatus(ctx, config) {
  try {
    const route = await resolveVisionRoute(ctx, config, {
      checkModel: false,
      signal: AbortSignal.timeout(5_000),
    })
    return {
      available: true,
      provider: route.provider,
      model: route.model,
      authKind: route.authKind,
      configuredProvider: config.visionProvider,
    }
  } catch (error) {
    const normalized = toPaperReaderError(error, 'VISION_UNAVAILABLE')
    return {
      available: false,
      provider: null,
      model: VISION_MODEL,
      configuredProvider: config.visionProvider,
      code: normalized.code,
      message: normalized.message,
    }
  }
}

function layoutCacheName(page, reasoningEffort) {
  return `page-${page}-${LAYOUT_PROMPT_VERSION}-${reasoningEffort}.json`
}

async function readCachedLayout(cache, fileId, page, reasoningEffort) {
  const cached = await cache.read('layout', fileId, layoutCacheName(page, reasoningEffort))
  if (cached === null) return null
  if (cached.fileId !== fileId || cached.page !== page || cached.layoutVersion !== LAYOUT_PROMPT_VERSION
    || cached.vision?.reasoningEffort !== reasoningEffort
    || !Array.isArray(cached.blocks)) return null
  return cached
}

/**
 * Recognize one page and return its normalized block list.
 *
 * @param {object} ctx
 * @param {object} config normalized plugin config
 * @param {CacheStore} cache
 * @param {SingleFlight} singleFlight
 * @param {object} input
 * @param {string} input.fileId
 * @param {number} input.page
 * @param {boolean} [input.force]
 * @param {{dataBase64: string, mediaType: string, width?: number, height?: number}} [input.image]
 * @param {{items?: {text: string, bbox: number[]}[], charCount?: number}} [input.nativeText]
 */
export async function analyzePage(ctx, config, cache, singleFlight, input) {
  const { fileId, page } = input
  if (!isFileId(fileId)) {
    throw new PaperReaderError('文件标识无效；请重新选择 PDF。', 'BAD_REQUEST')
  }
  if (!Number.isInteger(page) || page < 1 || page > 100_000) {
    throw new PaperReaderError('页码无效。', 'BAD_REQUEST')
  }

  const force = input.force === true
  const requestStart = performance.now()
  let outerCacheReadMs = 0
  if (!force) {
    const cacheStart = performance.now()
    const cached = await readCachedLayout(cache, fileId, page, config.visionReasoningEffort)
    outerCacheReadMs = performance.now() - cacheStart
    if (cached !== null) {
      const timings = {
        cached: true,
        cacheReadMs: ms(outerCacheReadMs),
        totalMs: ms(performance.now() - requestStart),
      }
      logTiming(ctx, page, timings, 'cache-hit timing')
      return { ...cached, cached: true, timings }
    }
  }

  return singleFlight.run(`layout:${fileId}:${page}`, async () => {
    const jobStart = performance.now()
    let cacheReadMs = outerCacheReadMs
    if (!force) {
      const cacheStart = performance.now()
      const cached = await readCachedLayout(cache, fileId, page, config.visionReasoningEffort)
      cacheReadMs += performance.now() - cacheStart
      if (cached !== null) {
        const timings = {
          cached: true,
          cacheReadMs: ms(cacheReadMs),
          totalMs: ms(performance.now() - jobStart),
        }
        logTiming(ctx, page, timings, 'cache-hit timing')
        return { ...cached, cached: true, timings }
      }
    }

    const nativeItems = Array.isArray(input.nativeText?.items) ? input.nativeText.items : []
    const charCount = typeof input.nativeText?.charCount === 'number'
      ? input.nativeText.charCount
      : countNativeChars(nativeItems)
    const hasNativeText = charCount >= config.minNativeTextChars

    const image = input.image
    if (image === null || typeof image !== 'object'
      || typeof image.dataBase64 !== 'string' || image.dataBase64 === '') {
      throw new PaperReaderError(
        '识别该页需要页面图像，但请求中没有页图。请重试或刷新页面。',
        'PAGE_IMAGE_REQUIRED',
      )
    }
    const mediaType = typeof image.mediaType === 'string' ? image.mediaType.toLowerCase() : ''
    if (!IMAGE_MEDIA_TYPES.has(mediaType)) {
      throw new PaperReaderError(
        `不支持的页图格式：${mediaType || 'empty'}。仅接受 JPEG、PNG、WebP 或 GIF。`,
        'PAGE_IMAGE_UNSUPPORTED',
      )
    }
    const bytes = Buffer.from(image.dataBase64, 'base64')
    if (bytes.length === 0) {
      throw new PaperReaderError('页图为空，无法识别。', 'PAGE_IMAGE_REQUIRED')
    }
    if (bytes.length > config.maxPageImageBytes) {
      throw new PaperReaderError(
        `页图过大（${bytes.length} 字节，上限 ${config.maxPageImageBytes} 字节）。请降低渲染分辨率后重试。`,
        'PAGE_IMAGE_TOO_LARGE',
        { bytes: bytes.length, maxBytes: config.maxPageImageBytes },
      )
    }

    const routeStart = performance.now()
    const route = await resolveVisionRoute(ctx, config, { signal: AbortSignal.timeout(10_000) })
    const routeResolveMs = performance.now() - routeStart
    const extension = mediaType === 'image/png' ? 'png'
      : mediaType === 'image/webp' ? 'webp'
        : mediaType === 'image/gif' ? 'gif' : 'jpg'
    let attachment
    const attachmentStart = performance.now()
    try {
      attachment = await ctx.attachments.saveImage({
        data: bytes,
        mediaType,
        name: `paper-reader-${fileId.slice(0, 12)}-p${page}.${extension}`,
      })
    } catch (error) {
      throw new PaperReaderError(
        `页图无法保存为 DSH 图片附件：${error instanceof Error ? error.message : String(error)}`,
        'PAGE_IMAGE_REJECTED',
        { cause: error instanceof Error ? error.message : String(error) },
      )
    }
    const attachmentSaveMs = performance.now() - attachmentStart

    const prompt = buildLayoutPrompt({ hasNativeText, page })
    const visionStart = performance.now()
    const result = await streamModelText({
      ctx,
      provider: route.provider,
      model: route.model,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', attachment },
          { type: 'text', text: prompt },
        ],
      }],
      maxTokens: config.visionMaxTokens,
      timeoutMs: config.layoutTimeoutMs,
      reasoningEffort: config.visionReasoningEffort,
      context: 'vision',
    })
    const visionCallMs = performance.now() - visionStart
    if (result.truncated) {
      throw new PaperReaderError(
        `deepseek-flash 的版面结果超过输出上限（${config.visionMaxTokens} tokens），未完整返回。请提高 visionMaxTokens 后重试。`,
        'LAYOUT_TRUNCATED',
        { provider: route.provider, model: route.model },
      )
    }

    const postStart = performance.now()
    const parsed = parseLayoutResponse(result.text, page)
    const blocks = hasNativeText ? mergeNativeText(parsed, nativeItems) : parsed
    const postProcessMs = performance.now() - postStart
    const layout = {
      layoutVersion: LAYOUT_PROMPT_VERSION,
      fileId,
      page,
      mode: hasNativeText ? 'native-text' : 'vision-ocr',
      blocks,
      vision: {
        provider: route.provider,
        model: route.model,
        authKind: route.authKind,
        reasoningEffort: config.visionReasoningEffort,
      },
      image: {
        mediaType,
        bytes: bytes.length,
        ...(Number.isFinite(Number(image.width)) ? { width: Number(image.width) } : {}),
        ...(Number.isFinite(Number(image.height)) ? { height: Number(image.height) } : {}),
      },
      createdAt: new Date().toISOString(),
      ...(result.usage === undefined ? {} : { usage: result.usage }),
    }

    let cacheWriteMs = 0
    try {
      const writeStart = performance.now()
      await cache.write('layout', fileId, layoutCacheName(page, config.visionReasoningEffort), layout)
      cacheWriteMs = performance.now() - writeStart
    } catch (error) {
      ctx.logger?.warn?.(`paper-reader: 版面缓存写入失败：${error instanceof Error ? error.message : String(error)}`)
    }
    const timings = {
      cached: false,
      cacheReadMs: ms(cacheReadMs),
      routeResolveMs: ms(routeResolveMs),
      attachmentSaveMs: ms(attachmentSaveMs),
      visionCallMs: ms(visionCallMs),
      postProcessMs: ms(postProcessMs),
      cacheWriteMs: ms(cacheWriteMs),
      totalMs: ms(performance.now() - jobStart),
      mode: hasNativeText ? 'native-text' : 'vision-ocr',
      promptChars: prompt.length,
      reasoningEffort: config.visionReasoningEffort,
      maxTokens: config.visionMaxTokens,
      pageImage: {
        mediaType,
        bytes: bytes.length,
        ...(Number.isFinite(Number(image.width)) ? { width: Number(image.width) } : {}),
        ...(Number.isFinite(Number(image.height)) ? { height: Number(image.height) } : {}),
      },
      nativeItems: nativeItems.length,
      nativeChars: charCount,
      blocks: blocks.length,
      outputChars: result.text.length,
      stream: result.metrics,
      ...(result.usage === undefined ? {} : { usage: result.usage }),
    }
    logTiming(ctx, page, timings)
    return { ...layout, cached: false, timings }
  })
}

/** Read a cached layout without invoking a model. */
export async function cachedLayout(cache, fileId, page, reasoningEffort = 'off') {
  if (!isFileId(fileId) || !Number.isInteger(page) || page < 1) {
    throw new PaperReaderError('文件标识或页码无效。', 'BAD_REQUEST')
  }
  const cached = await readCachedLayout(cache, fileId, page, reasoningEffort)
  return cached === null ? null : { ...cached, cached: true }
}
