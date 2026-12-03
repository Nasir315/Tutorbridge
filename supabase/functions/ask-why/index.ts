import { answerWhy } from '../_shared/domain/mockQuiz.ts'
import { SELF_HARM_MESSAGE } from '../_shared/domain/safety.ts'
import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || caller.role !== 'student') return json({ error: 'Students can ask.' }, 403)
  const body = await req.json().catch(() => null) as { question?: string; language?: 'en' | 'kn' } | null
  const question = body?.question?.trim() ?? ''
  if (!question) return json({ error: 'Type a question.' }, 400)
  const result = answerWhy(question, body?.language ?? 'en')
  const db = serviceClient()
  if (result.kind === 'self_harm') {
    await db.from('safety_alerts').insert({ student_id: caller.id, kind: 'self_harm' })
    return json({ message: SELF_HARM_MESSAGE, label: 'Written by AI' })
  }
  if (result.kind !== 'ok') return json({ message: 'I can only help with school topics.', label: 'Written by AI' })
  await db.from('curiosity_questions').insert({
    student_id: caller.id,
    question,
    answer: result.answer,
    saved: true,
    experiment: result.experiment,
  })
  return json({ message: result.answer, experiment: result.experiment, label: 'Written by AI' })
})
