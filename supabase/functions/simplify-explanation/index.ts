import { simplifyExplanation } from '../_shared/domain/mockQuiz.ts'
import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller) return json({ error: 'Sign in first.' }, 401)
  const body = await req.json().catch(() => null) as { questionId?: string; language?: 'en' | 'kn' } | null
  if (!body?.questionId) return json({ error: 'Missing question.' }, 400)
  const db = serviceClient()
  const { data: question } = await db.from('questions').select('explanation, answer').eq('id', body.questionId).maybeSingle()
  if (!question) return json({ error: 'Question not found.' }, 404)
  const simpler = simplifyExplanation(String(question.explanation), body.language ?? 'en', String(question.answer))
  await db.from('questions').update({ simpler_explanation: simpler }).eq('id', body.questionId)
  return json({ simpler, label: 'Written by AI' })
})
