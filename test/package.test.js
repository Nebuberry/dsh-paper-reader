import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkPackage } from '../scripts/check-package.mjs'
import { DICTIONARIES } from '../src/client/i18n.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('bundle manifest, patch, locale metadata, icon, client artifact, and docs pass static checks', async () => {
  assert.deepEqual(await checkPackage(root), [])
})

test('Chinese and English client dictionaries have identical, non-empty keys', () => {
  const zhKeys = Object.keys(DICTIONARIES.zh).sort()
  const enKeys = Object.keys(DICTIONARIES.en).sort()
  assert.deepEqual(zhKeys, enKeys)
  assert.ok(zhKeys.length > 70)
  for (const key of zhKeys) {
    assert.ok(DICTIONARIES.zh[key].trim() !== '', `zh.${key}`)
    assert.ok(DICTIONARIES.en[key].trim() !== '', `en.${key}`)
  }
})
