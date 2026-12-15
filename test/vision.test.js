import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveConfig } from '../host/config.js'
import { LAYOUT_PROMPT_VERSION } from '../host/layout.js'
import { createPaperReaderRoutes } from '../host/routes.js'
import { cachedLayout } from '../host/vision.js'
import { resolveVisionRoute } from '../host/vision.js'
import { createFakeContext } from './helpers/fake-ctx.js'
import {
  DOUBLE_COLUMN_BLOCKS,
  SINGLE_COLUMN_BLOCKS,
  asVisionBlocks,
  buildDoubleColumnPdf,
  buildScannedPdf,
  buildSingleColumnPdf,
  extractPageInfo,
} from './helpers/fixtures.js'

const FAKE_IMAGE = Buffer.from('not-a-real-jpeg-but-valid-for-the-fake-attachment-store').toString('base64')

async function makeHarness(t, options = {}) {
  const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-paper-reader-vision-'))
  t.after(() => fs.rm(cacheDir, { recursive: true, force: true }))
  const config = resolveConfig({ cacheDir, ...(options.config ?? {}) })
  const fake = createFakeContext(options.ctx ?? {})
  const routes = createPaperReaderRoutes(fake.ctx, config)
  return { cacheDir, config, fake, routes }
}

function analyzeBody(fileId, info, extra = {}) {
  return {
    fileId,
    page: 1,
    image: { dataBase64: FAKE_IMAGE, mediaType: 'image/jpeg', width: 1224, height: 1584 },
    nativeText: { items: info.items, charCount: info.charCount },
    pageSize: info.pageSize,
    ...extra,
  }
}

test('single-column: vision blocks are merged with native PDF text and cached', async t => {
  const fixture = await buildSingleColumnPdf()
  const info = await extractPageInfo(fixture.bytes, 1)
  assert.ok(info.charCount > 100)
  const { fake, routes } = await makeHarness(t, {
    ctx: {
      reply: () => JSON.stringify({ blocks: asVisionBlocks(SINGLE_COLUMN_BLOCKS) }),
      reasoning: 'R'.repeat(123),
    },
  })
  const fileId = 'a'.repeat(64)
  const first = await routes.handlers.analyze(analyzeBody(fileId, info))

  assert.equal(first.mode, 'native-text')
  assert.equal(first.cached, false)
  assert.equal(first.blocks.length, SINGLE_COLUMN_BLOCKS.length)
  assert.equal(first.vision.provider, 'deepseek-account')
  assert.equal(first.vision.model, 'deepseek-flash')
  assert.equal(first.vision.authKind, 'account')
  assert.equal(first.vision.reasoningEffort, 'off')
  for (const key of ['cacheReadMs', 'routeResolveMs', 'attachmentSaveMs', 'visionCallMs', 'postProcessMs', 'cacheWriteMs', 'totalMs']) {
    assert.equal(typeof first.timings[key], 'number', `timings.${key}`)
  }
  assert.equal(first.timings.mode, 'native-text')
  assert.ok(first.timings.outputChars > 0)
  assert.equal(first.timings.stream.reasoningChars, 123)
  assert.equal(first.timings.stream.visibleChars, first.timings.outputChars)
  assert.equal(typeof first.timings.stream.firstChunkMs, 'number')
  assert.equal(typeof first.timings.stream.firstTextMs, 'number')
  assert.ok(first.timings.stream.firstTextMs >= first.timings.stream.firstChunkMs)
  for (const [index, expected] of SINGLE_COLUMN_BLOCKS.entries()) {
    const block = first.blocks[index]
    assert.equal(block.page, 1)
    assert.equal(block.reading_order, index + 1)
    assert.match(block.id, /^p1-b\d+$/)
    if (expected.type === 'image') {
      assert.equal(block.text, '')
      assert.equal(block.translatable, false)
    } else {
      assert.ok(
        block.text.includes(expected.expect),
        `${expected.id} should include ${JSON.stringify(expected.expect)}; got ${JSON.stringify(block.text)}`,
      )
    }
  }
  assert.equal(first.blocks[0].translatable, true)
  assert.equal(first.blocks[4].translatable, true)
  assert.equal(first.blocks[6].translatable, false)
  assert.ok(first.blocks[4].text.includes('Figure 1'))
  assert.ok(first.blocks[5].text.includes('Baseline'))
  assert.ok(first.blocks[6].text.includes('E = mc'))
  assert.equal(first.blocks[8].text, '1')

  assert.equal(fake.llm.calls.length, 1)
  const call = fake.llm.calls[0]
  assert.equal(call.provider, 'deepseek-account')
  assert.equal(call.model, 'deepseek-flash')
  assert.equal(call.reasoningEffort, 'off')
  assert.equal(call.messages.length, 1)
  assert.equal(call.messages[0].content[0].type, 'image')
  assert.equal(call.messages[0].content[1].type, 'text')
  assert.match(call.messages[0].content[1].text, /Do not return text: native PDF text is merged locally/)
  assert.ok(!JSON.stringify(call.messages).includes('This paper studies how readers translate'))
  assert.equal(fake.attachments.saved.length, 1)
  assert.ok(fake.logs.some(message => /layout timing/.test(message) && /"visionCallMs"/.test(message)),
    'the Host must print a per-phase timing breakdown')

  fake.llm.reply = ''
  const second = await routes.handlers.analyze(analyzeBody(fileId, info))
  assert.equal(second.cached, true)
  assert.equal(second.timings.cached, true)
  assert.equal(fake.llm.calls.length, 1, 'the second request must be served from cache')

  const cached = await cachedLayout(routes.cache, fileId, 1, 'off')
  assert.equal(cached.layoutVersion, LAYOUT_PROMPT_VERSION)
  assert.equal(cached.blocks[0].text, first.blocks[0].text)
  assert.equal(await cachedLayout(routes.cache, fileId, 1, 'low'), null, 'reasoning effort is part of the layout cache key')
  const missing = await routes.handlers.layout({ fileId: 'c'.repeat(64), page: 1 })
  assert.equal(missing.cached, false)
  const hit = await routes.handlers.layout({ fileId, page: 1 })
  assert.equal(hit.cached, true)

  fake.llm.reply = () => JSON.stringify({ blocks: asVisionBlocks(SINGLE_COLUMN_BLOCKS) })
  const forced = await routes.handlers.analyze(analyzeBody(fileId, info, { force: true }))
  assert.equal(forced.cached, false)
  assert.equal(fake.llm.calls.length, 2, 'force must bypass the cache')
})

test('two-column: native items stay in their own column and reading order is sequential', async t => {
  const fixture = await buildDoubleColumnPdf()
  const info = await extractPageInfo(fixture.bytes, 1)
  const { routes } = await makeHarness(t, {
    ctx: { reply: () => JSON.stringify({ blocks: asVisionBlocks(DOUBLE_COLUMN_BLOCKS) }) },
  })
  const result = await routes.handlers.analyze(analyzeBody('b'.repeat(64), info))
  assert.equal(result.mode, 'native-text')
  assert.equal(result.blocks.length, DOUBLE_COLUMN_BLOCKS.length)
  for (const [index, expected] of DOUBLE_COLUMN_BLOCKS.entries()) {
    const block = result.blocks[index]
    if (expected.type === 'image') {
      assert.equal(block.text, '')
    } else {
      assert.ok(
        block.text.includes(expected.expect),
        `${expected.id} should include ${JSON.stringify(expected.expect)}; got ${JSON.stringify(block.text)}`,
      )
    }
  }
  const leftTexts = result.blocks.slice(1, 5).map(block => block.text).join('\n')
  const rightTexts = result.blocks.slice(5, 7).map(block => block.text).join('\n')
  assert.ok(!leftTexts.includes('Right column'))
  assert.ok(!rightTexts.includes('Left column'))
  assert.ok(result.blocks[6].text.includes('Right column first line'))
  assert.deepEqual(result.blocks.map(block => block.reading_order), [1, 2, 3, 4, 5, 6, 7, 8, 9])
})

test('scanned/image-only page uses vision-extracted text and does not claim native text', async t => {
  const fixture = await buildScannedPdf()
  const info = await extractPageInfo(fixture.bytes, 1)
  assert.equal(info.items.length, 0)
  assert.equal(info.charCount, 0)
  const scannedBlocks = [
    { id: 'title', type: 'title', bbox: [80, 30, 780, 100], reading_order: 1, text: 'On-Demand Translation of English Papers' },
    { id: 'para', type: 'paragraph', bbox: [80, 115, 800, 200], reading_order: 2, text: 'This paper studies how readers translate academic papers on demand.' },
    { id: 'image', type: 'image', bbox: [100, 300, 460, 450], reading_order: 3, text: '' },
    { id: 'caption', type: 'caption', bbox: [100, 455, 650, 490], reading_order: 4, text: 'Figure 1: A separate caption for the figure.' },
  ]
  const { fake, routes } = await makeHarness(t, {
    ctx: { reply: () => JSON.stringify({ blocks: scannedBlocks }) },
  })
  const result = await routes.handlers.analyze(analyzeBody('d'.repeat(64), info))
  assert.equal(result.mode, 'vision-ocr')
  assert.equal(result.blocks.length, 4)
  assert.equal(result.blocks[0].text, scannedBlocks[0].text)
  assert.equal(result.blocks[1].text, scannedBlocks[1].text)
  assert.equal(result.blocks[3].text, scannedBlocks[3].text)
  assert.match(fake.llm.calls[0].messages[0].content[1].text, /Transcribe the complete readable text/)
  assert.equal(fake.attachments.saved[0].mediaType, 'image/jpeg')
})

test('auto route prefers the signed-in account and uses the API-key route only when signed out', async t => {
  const fixture = await buildDoubleColumnPdf()
  const info = await extractPageInfo(fixture.bytes, 1)

  const signedOut = await makeHarness(t, {
    ctx: {
      accountStatus: 'signed-out',
      reply: () => JSON.stringify({ blocks: asVisionBlocks(DOUBLE_COLUMN_BLOCKS) }),
    },
  })
  const viaKey = await signedOut.routes.handlers.analyze(analyzeBody('e'.repeat(64), info))
  assert.equal(viaKey.vision.provider, 'deepseek-official')
  assert.equal(viaKey.vision.authKind, 'api-key')
  assert.equal(signedOut.fake.llm.calls[0].provider, 'deepseek-official')
  assert.equal(signedOut.fake.llm.calls[0].model, 'deepseek-flash')

  const keyMissing = await makeHarness(t, {
    ctx: { accountStatus: 'signed-out', apiKeyConfigured: false },
  })
  await assert.rejects(
    () => keyMissing.routes.handlers.analyze(analyzeBody('e'.repeat(64), info)),
    error => error.code === 'VISION_AUTH_REQUIRED' && /未登录/.test(error.message),
  )
  assert.equal(keyMissing.fake.llm.calls.length, 0)
})

test('an account route that cannot accept images fails; it never falls back to another route', async t => {
  const fixture = await buildSingleColumnPdf()
  const info = await extractPageInfo(fixture.bytes, 1)
  const { fake, routes } = await makeHarness(t, {
    ctx: { imageModalities: { 'deepseek-account': ['text'], 'deepseek-official': ['text', 'image'] } },
  })
  await assert.rejects(
    () => routes.handlers.analyze(analyzeBody('f'.repeat(64), info)),
    error => error.code === 'VISION_IMAGE_UNSUPPORTED' && error.details.provider === 'deepseek-account',
  )
  assert.equal(fake.llm.calls.length, 0)
  assert.equal(fake.attachments.saved.length, 0)
})

test('no registered vision route and malformed vision JSON produce explicit errors', async t => {
  const fixture = await buildSingleColumnPdf()
  const info = await extractPageInfo(fixture.bytes, 1)
  const noRoute = await makeHarness(t, { ctx: { providers: [] } })
  await assert.rejects(
    () => noRoute.routes.handlers.analyze(analyzeBody('1'.repeat(64), info)),
    error => error.code === 'VISION_UNAVAILABLE',
  )

  const badJson = await makeHarness(t, { ctx: { reply: 'I cannot produce JSON today.' } })
  await assert.rejects(
    () => badJson.routes.handlers.analyze(analyzeBody('2'.repeat(64), info)),
    error => error.code === 'LAYOUT_PARSE_FAILED',
  )
  const cached = await badJson.routes.handlers.layout({ fileId: '2'.repeat(64), page: 1 })
  assert.equal(cached.cached, false, 'a failed recognition must not be cached as a layout')
})

test('resolveVisionRoute and status report the effective provider without invoking a model', async t => {
  const noImage = await makeHarness(t, {
    ctx: { accountStatus: 'signed-out', apiKeyConfigured: true, imageModalities: { 'deepseek-official': ['text'] } },
  })
  const status = await noImage.routes.handlers.status({})
  assert.equal(status.vision.available, true, 'status does not call the model and is presence-only')
  assert.equal(status.vision.provider, 'deepseek-official')
  await assert.rejects(
    () => resolveVisionRoute(noImage.fake.ctx, noImage.config, {}),
    error => error.code === 'VISION_IMAGE_UNSUPPORTED',
  )
  assert.equal(noImage.fake.llm.calls.length, 0)

  const explicit = await makeHarness(t, { config: { visionProvider: 'deepseek-account' }, ctx: { accountStatus: 'signed-out' } })
  await assert.rejects(
    () => resolveVisionRoute(explicit.fake.ctx, explicit.config, {}),
    error => error.code === 'VISION_AUTH_REQUIRED',
  )
})
