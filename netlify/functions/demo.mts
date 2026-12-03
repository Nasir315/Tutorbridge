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

let salt: Promise<string> | null = null

/** DEMO_HASH_SALT if set, or a random secret kept in the database. */
function hashSalt(): Promise<string> {
  salt ??= (async () => {
    const fromEnv = Netlify.env.get('DEMO_HASH_SALT')
    if (fromEnv) return fromEnv
    const made = crypto.randomUUID() + crypto.randomUUID()
    await query('insert into demo_secret (id, salt) values (1, $1) on conflict (id) do nothing', [made])
    const [row] = await query<{ salt: string }>('select salt from demo_secret where id = 1')
    return row.salt
  })().catch((error) => {
    salt = null
    throw error
  })
  return salt
}

export default async (request: Request, context: Context) => {
  const api = createApi({ query, ip: context.ip ?? 'unknown', salt: await hashSalt() })
  return api.handle(request)
}

export const config: Config = {
  path: '/api/demo/*',
}
