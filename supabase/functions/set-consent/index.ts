import { CONSENT_PURPOSES } from '../_shared/domain/types.ts'
import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller) return json({ error: 'Sign in first.' }, 401)
  const body = await req.json().catch(() => null) as { studentId?: string; purpose?: string; grant?: boolean; withdrawAll?: boolean; recordAll?: boolean } | null
  if (!body?.studentId) return json({ error: 'Missing student.' }, 400)
  const db = serviceClient()
  if (caller.role === 'guardian') {
    const { data: link } = await db.from('guardians_children').select('student_id').eq('guardian_id', caller.id).eq('student_id', body.studentId).maybeSingle()
    if (!link) return json({ error: 'That child is not linked to you.' }, 403)
  } else if (caller.role !== 'admin') {
    return json({ error: 'Not allowed.' }, 403)
  }
  if (body.recordAll && caller.role === 'admin') {
    for (const purpose of CONSENT_PURPOSES) {
      await db.from('consents').insert({ guardian_id: caller.id, student_id: body.studentId, purpose, granted_at: new Date().toISOString() })
    }
  } else if (body.withdrawAll) {
    await db.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('student_id', body.studentId).is('withdrawn_at', null)
  } else if (body.purpose && body.grant) {
    await db.from('consents').insert({ guardian_id: caller.id, student_id: body.studentId, purpose: body.purpose, granted_at: new Date().toISOString() })
  }
  const { data: rows } = await db.from('consents').select('purpose, withdrawn_at, granted_at').eq('student_id', body.studentId)
  const active = CONSENT_PURPOSES.every((purpose) => (rows ?? []).some((row) => row.purpose === purpose && row.granted_at && !row.withdrawn_at))
  await db.from('profiles').update({ status: active ? 'active' : 'pending_consent' }).eq('id', body.studentId)
  return json({ active })
})
