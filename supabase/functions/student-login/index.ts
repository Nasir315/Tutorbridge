import { createClient } from 'npm:@supabase/supabase-js@2'
import { PIN_LOCK_MINUTES, PIN_MAX_FAILURES } from '../_shared/domain/limits.ts'
import { serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const body = await req.json().catch(() => null) as { username?: string; pin?: string } | null
  const username = (body?.username ?? '').trim().toLowerCase()
  const pin = body?.pin ?? ''
  if (!/^[a-z][a-z0-9]{2,15}$/.test(username) || !/^[0-9]{6}$/.test(pin)) {
    return json({ error: 'That username or PIN is not right.' }, 400)
  }
  const db = serviceClient()
  const { data: guard } = await db.from('login_guards').select('failed_count, locked_until').eq('username', username).maybeSingle()
  if (guard?.locked_until && new Date(guard.locked_until).getTime() > Date.now()) {
    return json({ error: 'Please wait 15 minutes and try again.' }, 429)
  }
  const email = `${username}@students.tutorbridge.invalid`
  const anon = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await anon.auth.signInWithPassword({ email, password: pin })
  if (error || !data.session) {
    const failed = (guard?.failed_count ?? 0) + 1
    const locked = failed >= PIN_MAX_FAILURES ? new Date(Date.now() + PIN_LOCK_MINUTES * 60_000).toISOString() : null
    await db.from('login_guards').upsert({ username, failed_count: locked ? 0 : failed, locked_until: locked })
    return json({ error: locked ? 'Please wait 15 minutes and try again.' : 'That username or PIN is not right.' }, 401)
  }
  await db.from('login_guards').upsert({ username, failed_count: 0, locked_until: null })
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
})
