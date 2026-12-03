import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller) return json({ error: 'Sign in first.' }, 401)
  const body = await req.json().catch(() => null) as { studentId?: string } | null
  if (!body?.studentId) return json({ error: 'Missing student.' }, 400)
  const db = serviceClient()
  if (caller.role === 'guardian') {
    const { data: link } = await db.from('guardians_children').select('student_id').eq('guardian_id', caller.id).eq('student_id', body.studentId).maybeSingle()
    if (!link) return json({ error: 'That child is not linked to you.' }, 403)
  } else if (caller.role !== 'admin') {
    return json({ error: 'Not allowed.' }, 403)
  }
  const { error } = await db.auth.admin.deleteUser(body.studentId)
  if (error) return json({ error: error.message }, 400)
  return json({ ok: true })
})
