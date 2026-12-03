// A student logs in with username + PIN. After 5 wrong tries the username is locked for 15 minutes.
import { anonClient, serviceClient } from '../_shared/clients.ts'
import { PIN_RULE, USERNAME_RULE, json, preflight, studentEmail } from '../_shared/http.ts'

const MAX_TRIES = 5
const LOCK_MINUTES = 15
const WRONG = 'That username or PIN is not right.'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const body = (await req.json().catch(() => null)) as { username?: string; pin?: string } | null
  const username = (body?.username ?? '').trim().toLowerCase()
  const pin = body?.pin ?? ''
  if (!USERNAME_RULE.test(username) || !PIN_RULE.test(pin)) return json({ error: WRONG }, 400)

  const db = serviceClient()
  const { data: guard } = await db.from('login_guards').select('failed_count, locked_until').eq('username', username).maybeSingle()
  if (guard?.locked_until && new Date(guard.locked_until).getTime() > Date.now()) {
    return json({ error: `Too many tries. Please wait ${LOCK_MINUTES} minutes.` }, 429)
  }

  const { data, error } = await anonClient().auth.signInWithPassword({ email: studentEmail(username), password: pin })
  if (error || !data.session || data.user?.app_metadata?.role !== 'student') {
    const failed = (guard?.failed_count ?? 0) + 1
    const locked = failed >= MAX_TRIES ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null
    await db.from('login_guards').upsert({ username, failed_count: locked ? 0 : failed, locked_until: locked })
    return json({ error: locked ? `Too many tries. Please wait ${LOCK_MINUTES} minutes.` : WRONG }, 401)
  }
  await db.from('login_guards').upsert({ username, failed_count: 0, locked_until: null })
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
})
