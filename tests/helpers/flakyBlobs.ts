import { MemoryBlobs, type BlobStore } from '../../server/blobStore'

/** Small seeded random numbers, so a failing run can be repeated exactly. */
export function seeded(seed: number) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 2 ** 32
  }
}

/** Like the error Netlify Blobs throws when the access token it holds has expired. */
export class TokenExpiredError extends Error {
  status = 401
  constructor() {
    super('Netlify Blobs has generated an internal error (Failed to decode token: Token expired)')
    this.name = 'BlobsInternalError'
  }
}

/**
 * A misbehaving Netlify Blobs, for tests. On top of real compare-and-set it can:
 *  - fail a call at random (a network blip or a 5xx),
 *  - serve a stale read (the previous value with its old etag), like eventual consistency,
 *  - expire the "token" of every client made before expireTokens() was called, like a warm function
 *    that still holds a token from an earlier request.
 */
export class FlakyBlobs {
  readonly backing = new MemoryBlobs()
  private previous = new Map<string, { data: string; etag: string }>()
  private generation = 0
  failures = 0
  staleReads = 0

  constructor(private options: { failRate?: number; staleRate?: number; random?: () => number } = {}) {}

  private random = () => (this.options.random ?? Math.random)()

  expireTokens() {
    this.generation += 1
  }

  /** A new client, like calling getStore() inside a request. Its token dies at the next expireTokens(). */
  client(): BlobStore {
    const issued = this.generation
    const check = () => {
      if (issued !== this.generation) throw new TokenExpiredError()
      if (this.random() < (this.options.failRate ?? 0)) {
        this.failures += 1
        throw new Error('Netlify Blobs has generated an internal error (503 Service Unavailable)')
      }
    }
    return {
      get: async (key) => {
        check()
        const current = await this.backing.get(key)
        const old = this.previous.get(key)
        if (current && old && old.etag !== current.etag && this.random() < (this.options.staleRate ?? 0)) {
          this.staleReads += 1
          return { ...old }
        }
        return current
      },
      set: async (key, data, condition) => {
        check()
        const before = await this.backing.get(key)
        const result = await this.backing.set(key, data, condition)
        if (result.modified && before) this.previous.set(key, before)
        return result
      },
      delete: async (key) => {
        check()
        await this.backing.delete(key)
      },
    }
  }
}
