/**
 * Demo accounts API: /api/demo/*. Stores demo students, mentors, classes, quiz scores and live-class
 * sessions in Netlify Database (Postgres). All demo data is deleted 7 days after an account is made.
 */
import type { Config, Context } from '@netlify/functions'
import { getDatabase } from '@netlify/database'
import { createApi, type Query } from '../../server/demoApi'

let db: ReturnType<typeof getDatabase> | null = null

const query: Query = async (text, params = []) => {
  db ??= getDatabase()
  const result = await db.pool.query(text, params as unknown[])
  return result.rows as never
}

export default async (request: Request, context: Context) => {
  const api = createApi({ query, ip: context.ip ?? 'unknown', salt: Netlify.env.get('DEMO_HASH_SALT') ?? context.site?.id ?? 'tutorbridge' })
  return api.handle(request)
}

export const config: Config = {
  path: '/api/demo/*',
}
