// A student makes their own account with a Class code from their school teacher or mentor.
// They choose a username and a 6-digit PIN. No email or phone is collected.
// The student is added to that Class straight away, and the Class's mentor becomes their mentor.
import { anonClient, serviceClient } from '../_shared/clients.ts'
import { PIN_RULE, USERNAME_RULE, json, preflight, studentEmail } from '../_shared/http.ts'

const CODE_RULE = /^[A-Z2-9]{6}$/

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early

  const body = (await req.json().catch(() => null)) as { code?: string; username?: string; pin?: string; displayName?: string; classLevel?: number } | null
  const code = (body?.code ?? '').trim().toUpperCase()
  const username = (body?.username ?? '').trim().toLowerCase()
  const pin = body?.pin ?? ''
  const displayName = (body?.displayName ?? '').trim().slice(0, 40)
  const classLevel = Number(body?.classLevel)
  if (!CODE_RULE.test(code)) return json({ error: 'That code did not work. Check it with your teacher.' }, 400)
  if (!displayName || !USERNAME_RULE.test(username) || !PIN_RULE.test(pin) || !(classLevel >= 6 && classLevel <= 10)) {
    return json({ error: 'Check your name, username, class and 6-digit PIN.' }, 400)
  }

  const db = serviceClient()
  const { data: found } = await db.from('class_codes').select('class_id, classes(id, mentor_id, is_open, max_students)').eq('code', code).maybeSingle()
  const cls = (found?.classes ?? null) as { id: string; mentor_id: string; is_open: boolean; max_students: number } | null
  if (!cls || !cls.is_open) return json({ error: 'That code did not work. Check it with your teacher.' }, 404)
  const { count } = await db.from('class_members').select('student_id', { count: 'exact', head: true }).eq('class_id', cls.id).eq('status', 'approved')
  if ((count ?? 0) >= cls.max_students) return json({ error: 'This class is full. Ask your teacher.' }, 409)

  const { data: taken } = await db.from('students').select('id').eq('username', username).maybeSingle()
  if (taken) return json({ error: 'That username is taken. Try another.' }, 409)

  const { data: created, error } = await db.auth.admin.createUser({
    email: studentEmail(username),
    password: pin,
    email_confirm: true,
    app_metadata: { role: 'student' },
  })
  if (error || !created.user) return json({ error: 'Could not make the account. Try another username.' }, 400)

  const { error: rowError } = await db.from('students').insert({
    id: created.user.id, mentor_id: cls.mentor_id, username, display_name: displayName, class_level: classLevel,
  })
  const { error: memberError } = rowError
    ? { error: rowError }
    : await db.from('class_members').insert({ class_id: cls.id, student_id: created.user.id, status: 'approved' })
  if (rowError || memberError) {
    await db.auth.admin.deleteUser(created.user.id)
    return json({ error: 'Could not make the account.' }, 400)
  }

  // Log the new student in, the same way student-login does.
  const { data: signedIn } = await anonClient().auth.signInWithPassword({ email: studentEmail(username), password: pin })
  if (!signedIn.session) return json({ ok: true })
  return json({ access_token: signedIn.session.access_token, refresh_token: signedIn.session.refresh_token })
})
