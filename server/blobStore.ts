/**
 * The tiny storage interface the demo API needs: whole values by key, with an optional
 * "only if nothing changed since I read it" write. Netlify Blobs implements it in production
 * (see netlify/functions/demo.mts); MemoryBlobs implements it for tests and the local server.
 * To move the demo to another store later (for example Supabase free), implement these 3 methods.
 */
export interface BlobStore {
  get(key: string): Promise<{ data: string; etag: string } | null>
  /** With onlyIfMatch or onlyIfNew, returns modified: false if someone else wrote first. */
  set(key: string, data: string, condition?: { onlyIfMatch?: string; onlyIfNew?: boolean }): Promise<{ modified: boolean; etag?: string }>
  delete(key: string): Promise<void>
}

/** In-memory BlobStore with real compare-and-set behaviour. Data is lost when the process stops. */
export class MemoryBlobs implements BlobStore {
  private items = new Map<string, { data: string; etag: string }>()
  private counter = 0
  /** How many times each call was made, so tests can check how chatty the API is. */
  calls = { get: 0, set: 0, delete: 0 }

  async get(key: string) {
    this.calls.get += 1
    await Promise.resolve()
    const found = this.items.get(key)
    return found ? { ...found } : null
  }

  async set(key: string, data: string, condition: { onlyIfMatch?: string; onlyIfNew?: boolean } = {}) {
    this.calls.set += 1
    await Promise.resolve()
    const found = this.items.get(key)
    if (condition.onlyIfNew && found) return { modified: false }
    if (condition.onlyIfMatch && found?.etag !== condition.onlyIfMatch) return { modified: false }
    this.counter += 1
    const etag = `"m${this.counter}"`
    this.items.set(key, { data, etag })
    return { modified: true, etag }
  }

  async delete(key: string) {
    this.calls.delete += 1
    this.items.delete(key)
  }

  keys(): string[] {
    return [...this.items.keys()]
  }
}
