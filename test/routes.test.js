import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'
import { resolveConfig } from '../host/config.js'
import { createPaperReaderRoutes } from '../host/routes.js'
import { createFakeContext } from './helpers/fake-ctx.js'

async function cacheDir(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-paper-reader-routes-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  return directory
}

test('HTTP routes return ok envelopes, JSON content type, and no-store caching', async t => {
  const directory = await cacheDir(t)
  const config = resolveConfig({ cacheDir: directory })
  const fake = createFakeContext({ reply: '译文' })
  const routes = createPaperReaderRoutes(fake.ctx, config)
  const statusRoute = routes.routes.find(route => route.path.endsWith('/status'))
  assert.deepEqual(statusRoute.methods, ['POST'])
  assert.equal(statusRoute.requestBody, 'buffered')

  const statusResponse = await statusRoute.fetch(new Request('http://localhost/api/paper-reader/status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))
  assert.equal(statusResponse.status, 200)
  assert.equal(statusResponse.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(statusResponse.headers.get('cache-control'), 'no-store')
  const statusPayload = await statusResponse.json()
  assert.equal(statusPayload.ok, true)
  assert.equal(statusPayload.value.vision.available, true)
  assert.equal(statusPayload.value.vision.provider, 'deepseek-account')
  assert.equal(statusPayload.value.vision.model, 'deepseek-flash')
  assert.equal(statusPayload.value.translation.available, true)
  assert.deepEqual(
    { provider: statusPayload.value.translation.provider, model: statusPayload.value.translation.model },
    { provider: 'deepseek-account', model: 'deepseek-v4-pro' },
  )

  const translateRoute = routes.routes.find(route => route.path.endsWith('/translate'))
  const translateResponse = await translateRoute.fetch(new Request('http://localhost/api/paper-reader/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'a'.repeat(64), page: 1, blockId: 'p1-b1', type: 'paragraph', text: 'one block',
    }),
  }))
  const translated = await translateResponse.json()
  assert.equal(translated.ok, true)
  assert.equal(translated.value.translation, '译文')
})

test('route errors stay structured JSON and never throw out of the Fetch handler', async t => {
  const directory = await cacheDir(t)
  const config = resolveConfig({ cacheDir: directory })
  const fake = createFakeContext()
  const routes = createPaperReaderRoutes(fake.ctx, config)
  const translateRoute = routes.routes.find(route => route.path.endsWith('/translate'))

  const malformed = await translateRoute.fetch(new Request('http://localhost/api/paper-reader/translate', {
    method: 'POST', body: '{not-json',
  }))
  const malformedPayload = await malformed.json()
  assert.equal(malformed.status, 200)
  assert.equal(malformedPayload.ok, false)
  assert.equal(malformedPayload.error.code, 'BAD_REQUEST')

  const imagePayload = await translateRoute.fetch(new Request('http://localhost/api/paper-reader/translate', {
    method: 'POST',
    body: JSON.stringify({
      fileId: 'a'.repeat(64), page: 1, blockId: 'p1-b3', type: 'image', text: '',
    }),
  }))
  const imageError = await imagePayload.json()
  assert.equal(imageError.ok, false)
  assert.equal(imageError.error.code, 'NOT_TRANSLATABLE')
  assert.equal(fake.llm.calls.length, 0)
})

test('apply registers all four authenticated routes and disposes them', async t => {
  const directory = await cacheDir(t)
  const fake = createFakeContext()
  const registered = []
  const disposed = []
  fake.ctx.connection = {
    fetch: {
      register(route) {
        registered.push(route)
        return async () => { disposed.push(route.path) }
      },
    },
  }
  apply(fake.ctx, { cacheDir: directory })
  assert.deepEqual(registered.map(route => route.path).sort(), [
    '/api/paper-reader/analyze-page',
    '/api/paper-reader/layout',
    '/api/paper-reader/status',
    '/api/paper-reader/translate',
  ])
  assert.ok(registered.every(route => route.methods.length === 1 && route.methods[0] === 'POST'))
  assert.ok(registered.every(route => route.requestBody === 'buffered'))
  for (const dispose of fake.ctx.effects) await dispose()
  assert.deepEqual(disposed.sort(), registered.map(route => route.path).sort())
})

test('invalid configuration is rejected at plugin entry', async t => {
  const directory = await cacheDir(t)
  const fake = createFakeContext()
  fake.ctx.connection = { fetch: { register: () => async () => {} } }
  assert.throws(
    () => apply(fake.ctx, { cacheDir: directory, visionProvider: 'third-party-vlm' }),
    /visionProvider must be one of/,
  )
  assert.throws(
    () => apply(fake.ctx, { cacheDir: directory, visionReasoningEffort: 'extreme' }),
    /visionReasoningEffort must be one of/,
  )
})
