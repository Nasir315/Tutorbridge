import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || caller.role !== 'admin') return json({ error: 'Only an admin can link a guardian.' }, 403)
  const body = await req.json().catch(() => null) as { guardianId?: string; studentId?: string } | null
  if (!body?.guardianId || !body.studentId) return json({ error: 'Missing people.' }, 400)
  const { error } = await serviceClient().from('guardians_children').upsert({ guardian_id: body.guardianId, student_id: body.studentId })
  if (error) return json({ error: error.message }, 400)
  return json({ ok: true })
})
