/** Defaults and validation for the paper-reader Host row. */
import os from 'node:os'
import path from 'node:path'

const VISION_PROVIDERS = new Set(['auto', 'deepseek-account', 'deepseek-official'])
const REASONING_EFFORTS = new Set(['off', 'low', 'high', 'max'])

function integer(value, fallback, name, min, max) {
  if (value === undefined || value === null || value === '') return fallback
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`paper-reader: config.${name} must be an integer from ${min} to ${max}`)
  }
  return number
}

function stringValue(value, fallback, name) {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'string') throw new Error(`paper-reader: config.${name} must be a string`)
  return value
}

/**
 * @param {Record<string, unknown>} [raw]
 */
export function resolveConfig(raw = {}) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const visionProvider = stringValue(source.visionProvider, 'auto', 'visionProvider').trim() || 'auto'
  if (!VISION_PROVIDERS.has(visionProvider)) {
    throw new Error('paper-reader: config.visionProvider must be one of auto, deepseek-account, deepseek-official')
  }
  const visionReasoningEffort = stringValue(source.visionReasoningEffort, 'off', 'visionReasoningEffort').trim() || 'off'
  if (!REASONING_EFFORTS.has(visionReasoningEffort)) {
    throw new Error('paper-reader: config.visionReasoningEffort must be one of off, low, high, max')
  }

  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const configuredCacheDir = stringValue(source.cacheDir, '', 'cacheDir').trim()
  const cacheDir = configuredCacheDir === ''
    ? path.join(dshHome, 'paper-reader-cache')
    : path.resolve(configuredCacheDir)

  return {
    visionProvider,
    visionReasoningEffort,
    visionMaxTokens: integer(source.visionMaxTokens, 16384, 'visionMaxTokens', 256, 65536),
    layoutTimeoutMs: integer(source.layoutTimeoutMs, 180_000, 'layoutTimeoutMs', 1_000, 2_147_483_647),
    translationMaxTokens: integer(source.translationMaxTokens, 8192, 'translationMaxTokens', 128, 65536),
    translationTimeoutMs: integer(source.translationTimeoutMs, 180_000, 'translationTimeoutMs', 1_000, 2_147_483_647),
    minNativeTextChars: integer(source.minNativeTextChars, 20, 'minNativeTextChars', 1, 100_000),
    maxPageImageBytes: integer(source.maxPageImageBytes, 24 * 1024 * 1024, 'maxPageImageBytes', 1_000, 50 * 1024 * 1024),
    cacheDir,
  }
}
