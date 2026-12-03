/**
 * Demo accounts API: /api/demo/*. Stores demo students, mentors, classes, quiz scores and live-class
 * messages in Netlify Blobs: a plain key-value store with no price of its own on the Free plan
 * (a Function call and its data transfer count toward the 300 free monthly credits, nothing else).
 * Nothing here needs a timer or a database: demo data older than 7 days is dropped the next time
 * anyone uses the demo. See DECISIONS.md, "Runs within free tiers".
 */
import type { Config, Context } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { createApi, type Deps } from '../../server/demoApi'
import { withRetries, type BlobStore } from '../../server/blobStore'

/**
 * A new Blobs client for every request. getStore() copies the short-lived access token of the
 * request it runs in, so a store made once at start-up keeps an expired token on a warm function and
 * every later call fails with "Token expired" (a 500). Strong consistency: a read right after a write
 * sees it, which the compare-and-set writes rely on.
 */
function makeStore(): BlobStore {
  const netlifyStore = getStore({ name: 'tutorbridge-demo', consistency: 'strong' })
  return {
    async get(key) {
      const found = await netlifyStore.getWithMetadata(key, { type: 'text' })
      return found?.etag ? { data: found.data, etag: found.etag } : null
    },
    async set(key, data, condition) {
      const result = condition?.onlyIfMatch
        ? await netlifyStore.set(key, data, { onlyIfMatch: condition.onlyIfMatch })
        : condition?.onlyIfNew
          ? await netlifyStore.set(key, data, { onlyIfNew: true })
          : await netlifyStore.set(key, data)
      return { modified: result.modified, etag: result.etag }
    },
    async delete(key) {
      await netlifyStore.delete(key)
    },
  }
}

/** The store for one request: a failed call is retried on a fresh client. */
const requestStore = () => withRetries(makeStore, { onRetry: (error, attempt) => console.warn(`blobs call failed (try ${attempt}):`, String(error).slice(0, 200)) })

const BUSY = 'The demo is busy for a moment. Please try again.'

// Remembered while this function instance stays warm.
let salt: Promise<string> | null = null
const tokenCache: NonNullable<Deps['tokenCache']> = new Map()

/** DEMO_HASH_SALT if set, or a random secret kept in the store. */
function hashSalt(store: BlobStore): Promise<string> {
  salt ??= (async () => {
    const fromEnv = Netlify.env.get('DEMO_HASH_SALT')
    if (fromEnv) return fromEnv
    await store.set('secret', crypto.randomUUID() + crypto.randomUUID(), { onlyIfNew: true })
    return (await store.get('secret'))!.data
  })().catch((error) => {
    salt = null
    throw error
  })
  return salt
}

export default async (request: Request, context: Context) => {
  const store = requestStore()
  try {
    const api = createApi({ store, ip: context.ip ?? 'unknown', salt: await hashSalt(store), tokenCache })
    return await api.handle(request)
  } catch (error) {
    console.error('demo function error', error)
    return Response.json({ error: BUSY, retryable: true }, { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '2' } })
  }
}

export const config: Config = {
  path: '/api/demo/*',
  // Netlify's own limit, free on every plan: it stops one visitor from running up the free monthly credits.
  // A live class polls about once every 1 to 3 seconds per person; a whole classroom behind one Wi-Fi fits.
  rateLimit: { windowLimit: 600, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
