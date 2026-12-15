/**
 * Stable error values for the paper-reader Host half.
 *
 * Every failure that reaches the browser is either a PaperReaderError or is
 * normalized into one here. The Client localizes the stable `code`; `message`
 * remains a useful technical fallback and is never a raw provider body.
 */

export class PaperReaderError extends Error {
  /**
   * @param {string} message technical, user-safe explanation
   * @param {string} code stable error code consumed by the Client
   * @param {Record<string, unknown>} [details]
   */
  constructor(message, code = 'PAPER_READER_ERROR', details = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause })
    this.name = 'PaperReaderError'
    this.code = code
    this.details = details
  }
}

/** Convert any thrown value to a PaperReaderError. */
export function toPaperReaderError(error, fallbackCode = 'PAPER_READER_ERROR') {
  if (error instanceof PaperReaderError) return error
  const message = error instanceof Error ? error.message : String(error)
  return new PaperReaderError(message, fallbackCode)
}

/** JSON-safe error object returned to the Client. */
export function errorPayload(error, fallbackCode = 'PAPER_READER_ERROR') {
  const normalized = toPaperReaderError(error, fallbackCode)
  return {
    code: normalized.code,
    message: normalized.message,
    ...(normalized.details && Object.keys(normalized.details).length > 0
      ? { details: safeDetails(normalized.details) }
      : {}),
  }
}

function safeDetails(details) {
  const result = {}
  for (const [key, value] of Object.entries(details)) {
    if (key === 'cause' || typeof value === 'function') continue
    if (value === undefined) continue
    result[key] = value
  }
  return result
}

const AUTH_CODES = new Set([
  'ACCOUNT_SIGN_IN_REQUIRED',
  'ACCOUNT_TOKEN_INVALID',
  'MISSING_CREDENTIAL',
  'INVALID_CREDENTIAL',
  'AUTH',
])

/**
 * Map a provider failure (the `finish.failure` object or a thrown LLM error)
 * to a stable, explicit plugin error. No provider/model fallback is attempted.
 *
 * @param {{message?: string, code?: string, status?: number}} failure
 * @param {{context?: 'vision' | 'translation', provider?: string, model?: string}} [meta]
 */
export function fromProviderFailure(failure, meta = {}) {
  const context = meta.context ?? 'vision'
  const provider = meta.provider ?? 'unknown'
  const model = meta.model ?? 'unknown'
  const providerCode = typeof failure?.code === 'string' && failure.code !== '' ? failure.code : 'UNKNOWN'
  const detail = typeof failure?.message === 'string' && failure.message !== ''
    ? failure.message
    : 'provider returned no message'
  const where = `${provider}/${model}`
  const baseDetails = { provider, model, providerCode, status: failure?.status }

  if (context === 'vision') {
    if (AUTH_CODES.has(providerCode)) {
      return new PaperReaderError(
        `deepseek-flash 视觉路由 ${where} 认证失败（${providerCode}）：请先在 DSH 登录 DeepSeek 账号，或配置 DeepSeek API Key。插件不会切换认证、模型或改用 OCR。`,
        'VISION_AUTH_REQUIRED',
        baseDetails,
      )
    }
    if (providerCode === 'UNSUPPORTED_CONTENT') {
      return new PaperReaderError(
        `视觉路由 ${where} 未接受图片输入（UNSUPPORTED_CONTENT）。当前 DSH 路由不支持图片，插件不会静默降级为文本识别或其他模型。`,
        'VISION_IMAGE_UNSUPPORTED',
        baseDetails,
      )
    }
    if (providerCode === 'QUOTA' || providerCode === 'ACCOUNT_QUOTA') {
      return new PaperReaderError(
        `deepseek-flash 视觉请求额度不足（${providerCode}）。请检查 DeepSeek 账号余额后重试。`,
        'VISION_QUOTA',
        baseDetails,
      )
    }
    if (providerCode === 'RATE_LIMIT') {
      return new PaperReaderError(
        `deepseek-flash 视觉请求被限流（RATE_LIMIT）。请稍后重试。`,
        'VISION_RATE_LIMIT',
        baseDetails,
      )
    }
    if (providerCode === 'TIMEOUT' || providerCode === 'ABORTED') {
      return new PaperReaderError(
        `deepseek-flash 版面识别超时或被取消（${providerCode}）。请重试当前页。`,
        'VISION_TIMEOUT',
        baseDetails,
      )
    }
    return new PaperReaderError(
      `deepseek-flash 版面识别失败（${where}，${providerCode}）：${detail}`,
      'VISION_FAILED',
      baseDetails,
    )
  }

  if (AUTH_CODES.has(providerCode)) {
    return new PaperReaderError(
      `翻译模型 ${where} 认证失败（${providerCode}）：请在 DSH 中登录 DeepSeek 账号或配置对应的 API Key。`,
      'TRANSLATION_AUTH_REQUIRED',
      baseDetails,
    )
  }
  if (providerCode === 'TIMEOUT' || providerCode === 'ABORTED') {
    return new PaperReaderError(
      `翻译模型 ${where} 请求超时或被取消（${providerCode}）。请重试。`,
      'TRANSLATION_TIMEOUT',
      baseDetails,
    )
  }
  if (providerCode === 'RATE_LIMIT') {
    return new PaperReaderError(
      `翻译模型 ${where} 被限流（RATE_LIMIT）。请稍后重试。`,
      'TRANSLATION_RATE_LIMIT',
      baseDetails,
    )
  }
  return new PaperReaderError(
    `翻译模型 ${where} 调用失败（${providerCode}）：${detail}`,
    'TRANSLATION_FAILED',
    baseDetails,
  )
}

/** Status code -> stable auth error helper used by route resolution. */
export function authRequiredError(message, details = {}) {
  return new PaperReaderError(message, 'VISION_AUTH_REQUIRED', details)
}
