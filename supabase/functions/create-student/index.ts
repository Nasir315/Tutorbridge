import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || (caller.role !== 'admin' && caller.role !== 'mentor')) return json({ error: 'Not allowed.' }, 403)
  const body = await req.json().catch(() => null) as { username?: string; pin?: string; displayName?: string; classLevel?: number; language?: 'en' | 'kn' } | null
  const username = (body?.username ?? '').trim().toLowerCase()
  const pin = body?.pin ?? ''
  if (!body?.displayName || !/^[a-z][a-z0-9]{2,15}$/.test(username) || !/^[0-9]{6}$/.test(pin)) {
    return json({ error: 'Check the username and the 6-digit PIN.' }, 400)
  }
  const db = serviceClient()
  const { data: created, error } = await db.auth.admin.createUser({
    email: `${username}@students.tutorbridge.invalid`,
    password: pin,
    email_confirm: true,
  })
  if (error || !created.user) return json({ error: error?.message ?? 'Could not create the student.' }, 400)
  const research = `R${created.user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`
  const { error: profileError } = await db.from('profiles').insert({
    id: created.user.id,
    role: 'student',
    display_name: body.displayName,
    username,
    language: body.language ?? 'en',
    class_level: body.classLevel ?? 8,
    status: 'pending_consent',
    research_code: research,
  })
  if (profileError) return json({ error: profileError.message }, 400)
  return json({ id: created.user.id })
})
