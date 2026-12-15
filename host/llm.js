/** Shared streaming call helper around the public `ctx.llm.stream()` API. */
import { PaperReaderError, fromProviderFailure } from './errors.js'

/**
 * Run one model call and collect its answer text.
 *
 * @param {object} options
 * @param {object} options.ctx Host context carrying `llm`.
 * @param {string} options.provider
 * @param {string} options.model
 * @param {object[]} options.messages
 * @param {string} [options.system]
 * @param {string} [options.reasoningEffort]
 * @param {number} options.maxTokens
 * @param {number} options.timeoutMs
 * @param {AbortSignal} [options.signal]
 * @param {'vision' | 'translation'} options.context
 * @returns {Promise<{text: string, truncated: boolean, finishKind: string, usage?: unknown}>}
 */
export async function streamModelText(options) {
  const {
    ctx,
    provider,
    model,
    messages,
    system,
    reasoningEffort,
    maxTokens,
    timeoutMs,
    signal,
    context,
  } = options

  if (signal?.aborted === true) {
    throw new PaperReaderError('请求已取消。', context === 'vision' ? 'VISION_TIMEOUT' : 'TRANSLATION_TIMEOUT')
  }

  const timeout = AbortSignal.timeout(Math.max(1, Math.min(2_147_483_647, Math.floor(timeoutMs))))
  let timedOut = false
  timeout.addEventListener('abort', () => { timedOut = true }, { once: true })
  const combined = signal === undefined ? timeout : AbortSignal.any([signal, timeout])

  const streamStart = performance.now()
  let text = ''
  let blockText = ''
  let finish
  let usage
  let firstChunkMs = null
  let firstReasoningMs = null
  let firstTextMs = null
  let reasoningChars = 0
  let chunks = 0
  try {
    const request = {
      provider,
      model,
      messages,
      maxTokens,
      signal: combined,
    }
    if (system !== undefined && system !== '') request.system = system
    if (reasoningEffort !== undefined && reasoningEffort !== '') request.reasoningEffort = reasoningEffort
    for await (const chunk of ctx.llm.stream(request)) {
      chunks += 1
      const elapsed = performance.now() - streamStart
      if (firstChunkMs === null) firstChunkMs = elapsed
      switch (chunk.type) {
        case 'text-delta':
          if (firstTextMs === null) firstTextMs = elapsed
          text += chunk.text
          break
        case 'reasoning-delta':
          if (firstReasoningMs === null) firstReasoningMs = elapsed
          reasoningChars += typeof chunk.text === 'string' ? chunk.text.length : 0
          break
        case 'block-end':
          if (chunk.block?.type === 'text') blockText += chunk.block.text ?? ''
          break
        case 'usage':
          usage = chunk.usage
          break
        case 'finish':
          finish = chunk.reason
          break
        default:
          // reasoning-delta / block-start / tool-call-delta are not answer text.
          break
      }
    }
  } catch (error) {
    if (timedOut) {
      throw new PaperReaderError(
        context === 'vision' ? 'deepseek-flash 版面识别超时。' : '翻译请求超时。',
        context === 'vision' ? 'VISION_TIMEOUT' : 'TRANSLATION_TIMEOUT',
        { provider, model },
      )
    }
    if (signal?.aborted === true) {
      throw new PaperReaderError(
        '请求已取消。',
        context === 'vision' ? 'VISION_TIMEOUT' : 'TRANSLATION_TIMEOUT',
        { provider, model },
      )
    }
    if (typeof error?.code === 'string') {
      throw fromProviderFailure(error, { context, provider, model })
    }
    throw new PaperReaderError(
      `${context === 'vision' ? '版面识别' : '翻译'}调用失败：${error instanceof Error ? error.message : String(error)}`,
      context === 'vision' ? 'VISION_FAILED' : 'TRANSLATION_FAILED',
      { provider, model },
    )
  }

  if (timedOut) {
    throw new PaperReaderError(
      context === 'vision' ? 'deepseek-flash 版面识别超时。' : '翻译请求超时。',
      context === 'vision' ? 'VISION_TIMEOUT' : 'TRANSLATION_TIMEOUT',
      { provider, model },
    )
  }
  if (finish === undefined) {
    throw new PaperReaderError(
      '模型请求没有返回终止状态。',
      context === 'vision' ? 'VISION_FAILED' : 'TRANSLATION_FAILED',
      { provider, model },
    )
  }
  if (finish.kind === 'error' || finish.kind === 'aborted') {
    throw fromProviderFailure(finish.failure, { context, provider, model })
  }
  if (finish.kind === 'tool-calls') {
    throw new PaperReaderError(
      context === 'vision'
        ? 'deepseek-flash 版面识别意外触发了工具调用。'
        : '翻译请求意外触发了工具调用。',
      context === 'vision' ? 'VISION_FAILED' : 'TRANSLATION_FAILED',
      { provider, model, providerCode: 'UNEXPECTED_TOOL_CALL' },
    )
  }

  const output = (text.trim() !== '' ? text : blockText).trim()
  return {
    text: output,
    truncated: finish.kind === 'max-tokens',
    finishKind: finish.kind,
    usage,
    metrics: {
      firstChunkMs: firstChunkMs === null ? null : Math.round(firstChunkMs * 10) / 10,
      firstReasoningMs: firstReasoningMs === null ? null : Math.round(firstReasoningMs * 10) / 10,
      firstTextMs: firstTextMs === null ? null : Math.round(firstTextMs * 10) / 10,
      reasoningChars,
      visibleChars: output.length,
      totalMs: Math.round((performance.now() - streamStart) * 10) / 10,
      chunks,
    },
  }
}
