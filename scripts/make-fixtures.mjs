/** Materialize the test fixtures as PDFs for manual reader checks. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildDoubleColumnPdf,
  buildScannedPdf,
  buildSingleColumnPdf,
} from '../test/helpers/fixtures.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'test', 'fixtures')
await fs.mkdir(outDir, { recursive: true })

for (const [name, build] of [
  ['single-column.pdf', buildSingleColumnPdf],
  ['double-column.pdf', buildDoubleColumnPdf],
  ['scanned.pdf', buildScannedPdf],
]) {
  const fixture = await build()
  const target = path.join(outDir, name)
  await fs.writeFile(target, fixture.bytes)
  console.log(`${name}: ${fixture.bytes.byteLength} bytes, ${fixture.pageCount} page(s)`)
}
