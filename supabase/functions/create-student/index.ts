// A mentor adds a student with a username and a 6-digit PIN. No email or phone is collected.
import { anonClient, serviceClient } from '../_shared/clients.ts'
import { PIN_RULE, USERNAME_RULE, json, preflight, studentEmail } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early

  const authorization = req.headers.get('Authorization') ?? ''
  const { data: who } = await anonClient(authorization).auth.getUser()
  if (!who.user || who.user.app_metadata?.role === 'student') return json({ error: 'Only mentors can add students.' }, 403)
  const db = serviceClient()
  const { data: mentor } = await db.from('mentors').select('id').eq('id', who.user.id).maybeSingle()
  if (!mentor) return json({ error: 'Only mentors can add students.' }, 403)

  const body = (await req.json().catch(() => null)) as { username?: string; pin?: string; displayName?: string; classLevel?: number } | null
  const username = (body?.username ?? '').trim().toLowerCase()
  const pin = body?.pin ?? ''
  const displayName = (body?.displayName ?? '').trim().slice(0, 40)
  const classLevel = Number(body?.classLevel)
  if (!displayName || !USERNAME_RULE.test(username) || !PIN_RULE.test(pin) || !(classLevel >= 6 && classLevel <= 10)) {
    return json({ error: 'Check the name, username, class and 6-digit PIN.' }, 400)
  }

  const { data: taken } = await db.from('students').select('id').eq('username', username).maybeSingle()
  if (taken) return json({ error: 'That username is taken. Try another.' }, 409)

  const { data: created, error } = await db.auth.admin.createUser({
    email: studentEmail(username),
    password: pin,
    email_confirm: true,
    app_metadata: { role: 'student' },
  })
  if (error || !created.user) return json({ error: 'Could not add the student. Try another username.' }, 400)

  const { error: rowError } = await db.from('students').insert({
    id: created.user.id,
    mentor_id: mentor.id,
    username,
    display_name: displayName,
    class_level: classLevel,
  })
  if (rowError) {
    await db.auth.admin.deleteUser(created.user.id)
    return json({ error: 'Could not add the student.' }, 400)
  }
  return json({ id: created.user.id })
})
