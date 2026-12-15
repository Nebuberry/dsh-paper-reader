/** On-demand, single-block translation using the current default chat model. */
import { SingleFlight, isFileId, sha256Hex } from './cache.js'
import { PaperReaderError } from './errors.js'
import {
  TARGET_LANGUAGE,
  TRANSLATION_PROMPT_VERSION,
  TRANSLATABLE_TYPES,
} from './layout.js'
import { streamModelText } from './llm.js'

const SYSTEM_PROMPT = [
  'You are a professional translator for English academic papers. Translate the user-provided English text into Simplified Chinese.',
  'Output requirements:',
  '- Return a valid Markdown translation. Use paragraphs, lists, emphasis, inline code, and Markdown tables where they improve readability. Do not wrap the whole answer in a Markdown code fence.',
  '- Use LaTeX for mathematical expressions: $...$ for inline math and $$...$$ for display math. Reproduce formulas, symbols, subscripts, superscripts, units, abbreviations, citations (such as [12]), and figure/table references exactly; do not simplify, omit, or rewrite mathematical notation.',
  '- Keep established technical terms and acronyms intact where appropriate.',
  '- Translate accurately and fluently in an academic register.',
  '- Do not summarize, explain, answer questions, or add content that is not in the source.',
  '- Output only the Chinese translation. No preamble, no notes, and no outer Markdown fence.',
].join('\n')

function translationCacheKey({ fileId, page, blockId, type, sourceHash, model, targetLang }) {
  return sha256Hex([
    fileId,
    page,
    blockId,
    type,
    sourceHash,
    targetLang,
    TRANSLATION_PROMPT_VERSION,
    model.provider,
    model.model,
  ].join('|'))
}

async function readCachedTranslation(cache, fileId, key, expected) {
  const cached = await cache.read('translation', fileId, `${key}.json`)
  if (cached === null) return null
  if (cached.sourceHash !== expected.sourceHash
    || cached.targetLang !== expected.targetLang
    || cached.model?.provider !== expected.model.provider
    || cached.model?.model !== expected.model.model
    || cached.promptVersion !== TRANSLATION_PROMPT_VERSION
    || typeof cached.translation !== 'string') return null
  return cached
}

/**
 * Translate exactly one content block.
 *
 * The model request carries the block text only (never the page image, the
 * page's other blocks, or the whole paper). The cache key includes the file,
 * page, block, source hash, target language, prompt version, and current
 * translation model, so a changed block or model cannot silently reuse an old
 * translation.
 *
 * @param {object} ctx
 * @param {object} config
 * @param {import('./cache.js').CacheStore} cache
 * @param {SingleFlight} singleFlight
 * @param {{fileId: string, page: number, blockId: string, type: string, text: string, targetLang?: string}} input
 */
export async function translateBlock(ctx, config, cache, singleFlight, input) {
  const { fileId, page, blockId, type, text } = input
  if (!isFileId(fileId)) {
    throw new PaperReaderError('文件标识无效；请重新选择 PDF。', 'BAD_REQUEST')
  }
  if (!Number.isInteger(page) || page < 1) {
    throw new PaperReaderError('页码无效。', 'BAD_REQUEST')
  }
  if (typeof blockId !== 'string' || blockId.trim() === '' || blockId.length > 200) {
    throw new PaperReaderError('内容块标识无效。', 'BAD_REQUEST')
  }
  if (!TRANSLATABLE_TYPES.has(type)) {
    throw new PaperReaderError(
      type === 'image' ? '图片块只展示，不参与翻译。' : `内容块类型 "${String(type)}" 不参与翻译。`,
      'NOT_TRANSLATABLE',
      { type },
    )
  }
  if (typeof text !== 'string' || text.trim() === '') {
    throw new PaperReaderError('该内容块没有可翻译的文本。', 'EMPTY_BLOCK_TEXT', { blockId })
  }
  if (text.length > 100_000) {
    throw new PaperReaderError('内容块文本过长，无法翻译。', 'BAD_REQUEST', { length: text.length })
  }

  const targetLang = input.targetLang === 'zh-CN' || input.targetLang === undefined
    ? TARGET_LANGUAGE
    : input.targetLang
  if (targetLang !== TARGET_LANGUAGE) {
    throw new PaperReaderError(
      `当前仅支持翻译为简体中文（${TARGET_LANGUAGE}）。`,
      'UNSUPPORTED_TARGET_LANGUAGE',
    )
  }

  const selection = ctx.get?.('agentDefaultModel')?.currentSelection?.()
  if (selection === undefined || selection === null
    || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
    throw new PaperReaderError(
      '无法读取 DSH 当前默认对话模型。请先在 DSH 中选择默认模型；插件不会改用视觉模型翻译。',
      'TRANSLATION_MODEL_UNAVAILABLE',
    )
  }
  const model = { provider: selection.provider, model: selection.model }
  const sourceHash = sha256Hex(text)
  const key = translationCacheKey({
    fileId,
    page,
    blockId,
    type,
    sourceHash,
    model,
    targetLang,
  })
  const expected = { sourceHash, targetLang, model }

  const cached = await readCachedTranslation(cache, fileId, key, expected)
  if (cached !== null) {
    return {
      ...cached,
      fileId,
      page,
      blockId,
      type,
      cached: true,
    }
  }

  return singleFlight.run(`translate:${key}`, async () => {
    const again = await readCachedTranslation(cache, fileId, key, expected)
    if (again !== null) {
      return { ...again, fileId, page, blockId, type, cached: true }
    }

    const result = await streamModelText({
      ctx,
      provider: model.provider,
      model: model.model,
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: [{ type: 'text', text }],
      }],
      ...(typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== ''
        ? { reasoningEffort: selection.reasoningEffort }
        : {}),
      maxTokens: config.translationMaxTokens,
      timeoutMs: config.translationTimeoutMs,
      context: 'translation',
    })
    if (result.truncated) {
      throw new PaperReaderError(
        `译文超过输出上限（${config.translationMaxTokens} tokens），未完整返回。请提高 translationMaxTokens 后重试。`,
        'TRANSLATION_TRUNCATED',
        { provider: model.provider, model: model.model },
      )
    }
    if (result.text === '') {
      throw new PaperReaderError(
        '翻译模型没有返回任何文本。',
        'TRANSLATION_EMPTY',
        { provider: model.provider, model: model.model },
      )
    }

    const record = {
      fileId,
      page,
      blockId,
      type,
      sourceHash,
      targetLang,
      translation: result.text,
      model,
      promptVersion: TRANSLATION_PROMPT_VERSION,
      createdAt: new Date().toISOString(),
      ...(result.usage === undefined ? {} : { usage: result.usage }),
    }
    try {
      await cache.write('translation', fileId, `${key}.json`, record)
    } catch (error) {
      ctx.logger?.warn?.(`paper-reader: 译文缓存写入失败：${error instanceof Error ? error.message : String(error)}`)
    }
    return { ...record, cached: false }
  })
}

/** Translation-model status for the reader UI. */
export function translationStatus(ctx) {
  const selection = ctx.get?.('agentDefaultModel')?.currentSelection?.()
  if (selection === undefined || selection === null
    || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
    return { available: false, provider: null, model: null }
  }
  return {
    available: true,
    provider: selection.provider,
    model: selection.model,
    reasoningEffort: selection.reasoningEffort ?? null,
  }
}
