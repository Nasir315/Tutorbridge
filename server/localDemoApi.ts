/**
 * Local only: serves /api/demo/* from `npm run dev` and `npm run preview` with an in-memory
 * store, so the demo accounts work without a Netlify login. Netlify uses
 * netlify/functions/demo.mts with Netlify Blobs instead. Data is lost when the server stops.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { MemoryBlobs } from './blobStore'
import { createApi } from './demoApi'

export function localDemoApi(): Plugin {
  const store = new MemoryBlobs()
  const tokenCache = new Map()

  async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    if (!req.url?.startsWith('/api/demo')) return next()
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
    const request = new Request(`http://local${req.url}`, { method: req.method, headers, body: chunks.length && req.method !== 'GET' ? Buffer.concat(chunks) : undefined })
    const api = createApi({ store, tokenCache, ip: req.socket.remoteAddress ?? 'local', salt: 'local', limits: { accountsPerIpPerHour: 1000, accountsPerDay: 100000, maxPeople: 100000, pinTriesPerIpPerQuarter: 1000 } })
    const response = await api.handle(request)
    res.statusCode = response.status
    response.headers.forEach((value, key) => res.setHeader(key, value))
    res.end(Buffer.from(await response.arrayBuffer()))
  }

  return {
    name: 'tutorbridge-local-demo-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next))
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next))
    },
  }
}
