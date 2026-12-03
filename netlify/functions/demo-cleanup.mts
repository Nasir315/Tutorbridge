/** Deletes demo accounts (and everything they made) once they are 7 days old. Runs daily at 20:30 UTC (2:00 AM in India). */
import type { Config } from '@netlify/functions'
import { getDatabase } from '@netlify/database'
import { createApi } from '../../server/demoApi'

export default async () => {
  const db = getDatabase()
  const api = createApi({ query: async (text, params = []) => (await db.pool.query(text, params as unknown[])).rows as never, ip: 'cleanup', salt: 'cleanup' })
  await api.cleanUp()
}

export const config: Config = {
  schedule: '30 20 * * *',
}
