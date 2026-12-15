/** Minimal fake Host context for paper-reader unit tests. */

export function createFakeContext(options = {}) {
  const providers = options.providers ?? ['deepseek-account', 'deepseek-official']
  const imageModalities = options.imageModalities ?? {}
  const accountState = options.accountStatus ?? 'credential-stored'
  const apiKeyConfigured = options.apiKeyConfigured ?? true
  const defaultModel = options.defaultModel ?? { provider: 'deepseek-account', model: 'deepseek-v4-pro', reasoningEffort: 'high' }

  const llm = {
    calls: [],
    reply: options.reply ?? '[]',
    reasoning: options.reasoning ?? '',
    failure: null,
    finish: null,
    listProviders() {
      return providers.map(id => ({ id, name: id === 'deepseek-account' ? 'DeepSeek Account' : 'DeepSeek API' }))
    },
    async resolveModelInfo(provider, model) {
      if (!providers.includes(provider)) throw new Error(`provider ${provider} is not registered`)
      return {
        provider,
        id: model,
        name: model,
        inputModalities: imageModalities[provider] ?? ['text', 'image'],
      }
    },
    stream(request) {
      llm.calls.push(request)
      const reply = typeof llm.reply === 'function' ? llm.reply(request) : llm.reply
      const reasoning = typeof llm.reasoning === 'function' ? llm.reasoning(request) : llm.reasoning
      const finish = llm.finish
      const failure = llm.failure
      return (async function* generate() {
        if (failure !== null) {
          yield { type: 'finish', reason: { kind: 'error', failure } }
          return
        }
        if (typeof reply === 'string' && reply !== '') {
          if (typeof reasoning === 'string' && reasoning !== '') {
            yield { type: 'reasoning-delta', index: 0, text: reasoning }
          }
          yield { type: 'text-delta', index: 0, text: reply }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: reply } }
          yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } }
        }
        yield {
          type: 'finish',
          reason: finish ?? { kind: reply === '' ? 'max-tokens' : 'stop' },
        }
      })()
    },
  }

  const attachments = {
    saved: [],
    async saveImage(input) {
      attachments.saved.push(input)
      return {
        attachmentId: `att-${attachments.saved.length}`,
        mediaType: input.mediaType,
        bytes: input.data.byteLength,
        width: 100,
        height: 100,
        ...(input.name === undefined ? {} : { name: input.name }),
      }
    },
  }

  const deepseekAccount = {
    async getState() {
      return { status: accountState, links: {}, attempt: null }
    },
  }

  const deepseekAuth = {
    candidates(request) {
      if (apiKeyConfigured === undefined) return []
      return [{
        kind: 'api-key',
        endpoint: 'https://api.deepseek.com/models',
        async configured() { return apiKeyConfigured },
      }]
    },
  }

  const agentDefaultModel = {
    currentSelection() { return defaultModel },
  }

  const warnings = []
  const logs = []
  const effects = []
  const services = {
    llm,
    attachments,
    deepseekAccount,
    deepseekAuth,
    agentDefaultModel,
  }

  const ctx = {
    llm,
    attachments,
    logger: { warn: message => warnings.push(message), info: message => logs.push(message) },
    warnings,
    logs,
    effects,
    get(name) { return services[name] },
    effect(callback) {
      const cleanup = callback()
      const disposer = typeof cleanup === 'function' ? cleanup : () => {}
      effects.push(disposer)
      return disposer
    },
  }

  return { ctx, llm, attachments, deepseekAccount, deepseekAuth, agentDefaultModel, warnings, logs, services }
}

export function fullPageBlocks() {
  return [{
    id: 'b1',
    type: 'paragraph',
    bbox: [0.05, 0.05, 0.95, 0.95],
    reading_order: 1,
    text: 'Fixture paragraph text.',
  }]
}
