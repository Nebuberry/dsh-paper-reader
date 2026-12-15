/** Persistent JSON cache and single-flight deduplication for paper-reader. */
import { createHash, randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const FILE_ID_PATTERN = /^[a-f0-9]{64}$/
const SAFE_NAME_PATTERN = /^[a-zA-Z0-9._-]+$/

export function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function isFileId(value) {
  return typeof value === 'string' && FILE_ID_PATTERN.test(value)
}

/**
 * A small content cache rooted outside the workspace.
 *
 * Layouts live under `<root>/layout/v1/<fileId>/page-<n>.json`;
 * translations live under `<root>/translation/v1/<fileId>/<key>.json`.
 * Every file is content-addressed by file ID, so switching documents never
 * mixes their cached pages or paragraphs.
 */
export class CacheStore {
  /** @param {string} root */
  constructor(root) {
    if (typeof root !== 'string' || root.trim() === '') throw new Error('cache root must be a non-empty path')
    this.root = path.resolve(root)
  }

  /** @returns {string} absolute JSON path, after validating every segment */
  pathFor(namespace, fileId, name) {
    if (typeof namespace !== 'string' || !SAFE_NAME_PATTERN.test(namespace)) {
      throw new Error('cache namespace is invalid')
    }
    if (!isFileId(fileId)) throw new Error('cache file ID is invalid')
    if (typeof name !== 'string' || !SAFE_NAME_PATTERN.test(name) || name.startsWith('.')) {
      throw new Error('cache entry name is invalid')
    }
    const base = path.resolve(this.root, namespace, 'v1', fileId)
    const target = path.resolve(base, name)
    if (target !== path.join(base, name)) throw new Error('cache path escapes its root')
    return target
  }

  async read(namespace, fileId, name) {
    const target = this.pathFor(namespace, fileId, name)
    try {
      const raw = await fs.readFile(target, 'utf8')
      const parsed = JSON.parse(raw)
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      if (error instanceof SyntaxError) return null
      // A cache miss must never break the operation; corrupt/unreadable entries
      // are treated as misses and replaced on the next successful call.
      return null
    }
  }

  async write(namespace, fileId, name, value) {
    const target = this.pathFor(namespace, fileId, name)
    const directory = path.dirname(target)
    await fs.mkdir(directory, { recursive: true })
    const temporary = path.join(
      directory,
      `.${path.basename(target)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`,
    )
    try {
      await fs.writeFile(temporary, `${JSON.stringify(value)}\n`, 'utf8')
      await fs.rename(temporary, target)
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => {})
      throw error
    }
  }
}

/** Merge concurrent identical work. A failed flight is removed for retry. */
export class SingleFlight {
  constructor() {
    /** @type {Map<string, Promise<unknown>>} */
    this.flights = new Map()
  }

  /**
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} work
   * @returns {Promise<T>}
   */
  run(key, work) {
    const existing = this.flights.get(key)
    if (existing !== undefined) return /** @type {Promise<T>} */ (existing)
    const flight = Promise.resolve()
      .then(work)
      .finally(() => {
        if (this.flights.get(key) === flight) this.flights.delete(key)
      })
    this.flights.set(key, flight)
    return flight
  }
}
