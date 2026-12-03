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
import type { BlobStore } from '../../server/blobStore'

// Strong consistency: a read right after a write sees it, which the compare-and-set writes rely on.
const netlifyStore = getStore({ name: 'tutorbridge-demo', consistency: 'strong' })

const store: BlobStore = {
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

// Remembered while this function instance stays warm.
let salt: Promise<string> | null = null
const tokenCache: NonNullable<Deps['tokenCache']> = new Map()

/** DEMO_HASH_SALT if set, or a random secret kept in the store. */
function hashSalt(): Promise<string> {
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
  const api = createApi({ store, ip: context.ip ?? 'unknown', salt: await hashSalt(), tokenCache })
  return api.handle(request)
}

export const config: Config = {
  path: '/api/demo/*',
  // Netlify's own limit, free on every plan: it stops one visitor from running up the free monthly credits.
  // A live class polls about once every 1 to 3 seconds per person; a whole classroom behind one Wi-Fi fits.
  rateLimit: { windowLimit: 600, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
