import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveConfig } from '../host/config.js'
import { createPaperReaderRoutes } from '../host/routes.js'
import { createFakeContext } from './helpers/fake-ctx.js'

const FILE_A = 'a'.repeat(64)
const FILE_B = 'b'.repeat(64)
const BLOCK_TEXT = 'Only the clicked paragraph is sent to the translation model.'

async function harness(t, options = {}) {
  const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-paper-reader-translate-'))
  t.after(() => fs.rm(cacheDir, { recursive: true, force: true }))
  const config = resolveConfig({ cacheDir, ...(options.config ?? {}) })
  const fake = createFakeContext({ reply: '这是译文。', ...(options.ctx ?? {}) })
  const routes = createPaperReaderRoutes(fake.ctx, config)
  return { fake, routes, config }
}

function request(overrides = {}) {
  return {
    fileId: FILE_A,
    page: 1,
    blockId: 'p1-b2',
    type: 'paragraph',
    text: BLOCK_TEXT,
    targetLang: 'zh-CN',
    ...overrides,
  }
}

test('translation uses the current default chat model and sends exactly one block of text', async t => {
  const { fake, routes } = await harness(t)
  const result = await routes.handlers.translate(request())
  assert.equal(result.translation, '这是译文。')
  assert.equal(result.cached, false)
  assert.deepEqual(result.model, { provider: 'deepseek-account', model: 'deepseek-v4-pro' })
  assert.equal(fake.llm.calls.length, 1)
  const call = fake.llm.calls[0]
  assert.equal(call.provider, 'deepseek-account')
  assert.equal(call.model, 'deepseek-v4-pro')
  assert.equal(call.reasoningEffort, 'high')
  assert.equal(call.messages.length, 1)
  assert.equal(call.messages[0].role, 'user')
  assert.deepEqual(call.messages[0].content, [{ type: 'text', text: BLOCK_TEXT }])
  assert.ok(!JSON.stringify(call.messages).includes('image'))
  assert.match(call.system, /professional translator for English academic papers/)
  assert.match(call.system, /valid Markdown translation/)
  assert.match(call.system, /Use LaTeX for mathematical expressions/)
  assert.match(call.system, /do not simplify, omit, or rewrite mathematical notation/)
  assert.match(call.system, /No preamble, no notes/)
})

test('repeated translation returns the cached block without another model call', async t => {
  const { fake, routes } = await harness(t)
  await routes.handlers.translate(request())
  fake.llm.reply = '不应出现的第二次译文。'
  const again = await routes.handlers.translate(request())
  assert.equal(again.cached, true)
  assert.equal(again.translation, '这是译文。')
  assert.equal(fake.llm.calls.length, 1)

  const otherPage = await routes.handlers.translate(request({ page: 2, blockId: 'p2-b1' }))
  assert.equal(otherPage.cached, false)
  assert.equal(fake.llm.calls.length, 2)

  const otherFile = await routes.handlers.translate(request({ fileId: FILE_B }))
  assert.equal(otherFile.cached, false)
  assert.equal(fake.llm.calls.length, 3, 'files have independent cache spaces')

  const changedText = await routes.handlers.translate(request({ text: `${BLOCK_TEXT} Extra.` }))
  assert.equal(changedText.cached, false)
  assert.equal(fake.llm.calls.length, 4, 'changed block text cannot reuse an old translation')
})

test('changing the default chat model creates a new translation cache entry', async t => {
  const { fake, routes } = await harness(t)
  await routes.handlers.translate(request())
  fake.agentDefaultModel.currentSelection = () => ({ provider: 'deepseek-account', model: 'deepseek-v4-pro-max' })
  fake.llm.reply = '新的模型译文。'
  const next = await routes.handlers.translate(request())
  assert.equal(next.cached, false)
  assert.equal(next.translation, '新的模型译文。')
  assert.deepEqual(next.model, { provider: 'deepseek-account', model: 'deepseek-v4-pro-max' })
  assert.equal(fake.llm.calls.length, 2)
  assert.equal(fake.llm.calls[1].model, 'deepseek-v4-pro-max')
})

test('old translation prompt versions are not reused', async t => {
  const { fake, routes, config } = await harness(t)
  await routes.handlers.translate(request())
  const directory = path.join(config.cacheDir, 'translation', 'v1', FILE_A)
  const files = await fs.readdir(directory)
  assert.equal(files.length, 1)
  const file = path.join(directory, files[0])
  const record = JSON.parse(await fs.readFile(file, 'utf8'))
  assert.equal(record.promptVersion, 'translate-v2')
  await fs.writeFile(file, JSON.stringify({ ...record, promptVersion: 'translate-v1' }))

  const fresh = await routes.handlers.translate(request())
  assert.equal(fresh.cached, false)
  assert.equal(fake.llm.calls.length, 2, 'a translate-v1 record cannot satisfy a translate-v2 request')
})

test('images and non-translatable or empty blocks are rejected before any model call', async t => {
  const { fake, routes } = await harness(t)
  await assert.rejects(
    () => routes.handlers.translate(request({ type: 'image', text: '' })),
    error => error.code === 'NOT_TRANSLATABLE' && /图片块只展示/.test(error.message),
  )
  await assert.rejects(
    () => routes.handlers.translate(request({ type: 'formula', text: 'E = mc^2' })),
    error => error.code === 'NOT_TRANSLATABLE',
  )
  await assert.rejects(
    () => routes.handlers.translate(request({ text: '   ' })),
    error => error.code === 'EMPTY_BLOCK_TEXT',
  )
  await assert.rejects(
    () => routes.handlers.translate(request({ targetLang: 'en' })),
    error => error.code === 'UNSUPPORTED_TARGET_LANGUAGE',
  )
  assert.equal(fake.llm.calls.length, 0)
})

test('translation failures are explicit, localized by code, and never cached as results', async t => {
  const { fake, routes } = await harness(t)
  fake.llm.failure = { code: 'ACCOUNT_SIGN_IN_REQUIRED', message: 'sign in required' }
  await assert.rejects(
    () => routes.handlers.translate(request()),
    error => error.code === 'TRANSLATION_AUTH_REQUIRED' && error.details.providerCode === 'ACCOUNT_SIGN_IN_REQUIRED',
  )

  fake.llm.failure = null
  fake.llm.reply = 'partial translation'
  fake.llm.finish = { kind: 'max-tokens' }
  await assert.rejects(
    () => routes.handlers.translate(request()),
    error => error.code === 'TRANSLATION_TRUNCATED',
  )

  fake.llm.finish = { kind: 'stop' }
  fake.llm.reply = ''
  await assert.rejects(
    () => routes.handlers.translate(request()),
    error => error.code === 'TRANSLATION_EMPTY',
  )

  fake.llm.finish = null
  fake.llm.reply = '恢复后的译文。'
  const recovered = await routes.handlers.translate(request())
  assert.equal(recovered.cached, false)
  assert.equal(recovered.translation, '恢复后的译文。')
  const retry = await routes.handlers.translate(request())
  assert.equal(retry.cached, true)
})

test('missing default model configuration gives an explicit error instead of using the vision model', async t => {
  const { fake, routes } = await harness(t, { ctx: { defaultModel: undefined } })
  fake.agentDefaultModel.currentSelection = () => undefined
  await assert.rejects(
    () => routes.handlers.translate(request()),
    error => error.code === 'TRANSLATION_MODEL_UNAVAILABLE',
  )
  assert.equal(fake.llm.calls.length, 0)
})
