/** Localize a stable Host error code; fall back to the Host's message. */

const ERROR_KEYS = {
  VISION_AUTH_REQUIRED: 'error.visionAuth',
  VISION_IMAGE_UNSUPPORTED: 'error.visionImageUnsupported',
  VISION_UNAVAILABLE: 'error.visionUnavailable',
  VISION_QUOTA: 'error.visionQuota',
  VISION_RATE_LIMIT: 'error.visionRateLimit',
  VISION_TIMEOUT: 'error.visionTimeout',
  VISION_FAILED: 'error.visionFailed',
  VISION_CAPABILITY_FAILED: 'error.visionCapability',
  LAYOUT_PARSE_FAILED: 'error.layoutParse',
  LAYOUT_EMPTY: 'error.layoutEmpty',
  LAYOUT_TRUNCATED: 'error.visionTruncated',
  PAGE_IMAGE_REQUIRED: 'error.pageImage',
  PAGE_IMAGE_UNSUPPORTED: 'error.pageImage',
  PAGE_IMAGE_TOO_LARGE: 'error.pageImage',
  PAGE_IMAGE_REJECTED: 'error.pageImage',
  TRANSLATION_AUTH_REQUIRED: 'error.translationAuth',
  TRANSLATION_MODEL_UNAVAILABLE: 'error.translationModel',
  TRANSLATION_FAILED: 'error.translationFailed',
  TRANSLATION_TIMEOUT: 'error.translationTimeout',
  TRANSLATION_RATE_LIMIT: 'error.translationRateLimit',
  TRANSLATION_TRUNCATED: 'error.translationTruncated',
  TRANSLATION_EMPTY: 'error.translationEmpty',
  NOT_TRANSLATABLE: 'error.notTranslatable',
  EMPTY_BLOCK_TEXT: 'error.emptyText',
  UNSUPPORTED_TARGET_LANGUAGE: 'error.unsupportedLanguage',
  BAD_REQUEST: 'error.badRequest',
  NETWORK: 'error.network',
  BAD_RESPONSE: 'error.network',
}

export function localizedError(error, t) {
  const code = typeof error?.code === 'string' ? error.code : ''
  const key = ERROR_KEYS[code]
  if (key !== undefined) {
    const text = t(key)
    if (typeof text === 'string' && text !== '' && text !== key) return text
  }
  if (code.startsWith('HTTP_')) {
    const text = t('error.network')
    if (typeof text === 'string' && text !== '' && text !== 'error.network') return text
  }
  if (typeof error?.message === 'string' && error.message !== '') return error.message
  return t('error.generic')
}
