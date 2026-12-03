import { answerWhy, assembleQuiz, simplifyExplanation } from '../../supabase/functions/_shared/domain/mockQuiz.ts'
import { overDailyLimit } from '../../supabase/functions/_shared/domain/limits.ts'
import { scheduleAfterAnswer, type ReviewState } from '../../supabase/functions/_shared/domain/reviewSchedule.ts'
import { classifyInput, SELF_HARM_MESSAGE, type HomeExperiment } from '../../supabase/functions/_shared/domain/safety.ts'
import { validateQuestion } from '../../supabase/functions/_shared/domain/validateQuiz.ts'
import { normaliseText } from '../../supabase/functions/_shared/domain/normalise.ts'
import { FRACTION_PAGE, KANNADA_PAGE, PLANT_PAGE } from '../../supabase/functions/_shared/domain/passages.ts'
import type { AccountStatus, AssessmentKind, GenOptions, Language, QuizQuestion, Role } from '../../supabase/functions/_shared/domain/types.ts'
import { CONSENT_PURPOSES } from '../../supabase/functions/_shared/domain/types.ts'

export const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  meera: '22222222-2222-4222-8222-222222222222',
  rohan: '33333333-3333-4333-8333-333333333333',
  dev: '44444444-4444-4444-8444-444444444441',
  asha: '44444444-4444-4444-8444-444444444442',
  imran: '44444444-4444-4444-8444-444444444443',
  lata: '44444444-4444-4444-8444-444444444444',
  anita: '55555555-5555-4555-8555-555555555551',
  ravi: '55555555-5555-4555-8555-555555555552',
} as const

export interface Profile {
  id: string
  role: Role
  displayName: string
  username: string | null
  language: Language
  classLevel: number | null
  collegeName: string | null
  verified: boolean
  status: AccountStatus
  researchCode: string
}

export interface DemoQuestion extends QuizQuestion {
  id: string
  quizId: string
  position: number
  simpler: string | null
}

export interface Pipeline {
  characters: number
  kept: number
  dropped: number
  cacheHit: boolean
  input: 'scan' | 'paste' | 'mentor'
}

export interface DemoDb {
  profiles: Profile[]
  links: { guardianId: string; studentId: string }[]
  consents: { id: string; guardianId: string; studentId: string; purpose: string; grantedAt: string | null; withdrawnAt: string | null }[]
  assignments: { mentorId: string; studentId: string; active: boolean }[]
  sources: { id: string; studentId: string; text: string; language: Language; classLevel: number; subject: string; imageDeletedAt: string | null; createdAt: string }[]
  quizzes: { id: string; sourceId: string; createdBy: string; settings: GenOptions; pipeline: Pipeline; reviewStatus: 'pending' | 'approved'; assigned: boolean; createdAt: string }[]
  questions: DemoQuestion[]
  attempts: { id: string; quizId: string; studentId: string; startedAt: string; finishedAt: string | null; score: number | null; minutes: number | null }[]
  responses: { id: string; attemptId: string; questionId: string; answer: string; correct: boolean; flagged: boolean; answeredAt: string }[]
  cards: ({ studentId: string; questionId: string } & ReviewState)[]
  notes: { id: string; mentorId: string; studentId: string; note: string; createdAt: string }[]
  goals: { studentId: string; mentorId: string; weekStart: string; target: number }[]
  curiosity: { id: string; studentId: string; question: string; answer: string; saved: boolean; experiment: HomeExperiment | null; createdAt: string }[]
  assessments: { id: string; studentId: string; chapter: string; kind: AssessmentKind; score: number; minutes: number | null; takenAt: string }[]
  alerts: { id: string; studentId: string; kind: 'self_harm' | 'report'; createdAt: string; seenAt: string | null }[]
  events: { studentId: string; at: string; outcome: string }[]
  devices: { id: string; ownerStudentId: string; mentorId: string; name: string; active: boolean; createdAt: string }[]
  readings: { id: string; deviceId: string; takenAt: string; temperatureC: number; humidityPct: number; lightPct: number; soilPct: number }[]
  sessions: { id: string; mentorId: string; studentId: string; startedAt: string; minutes: number; topics: string; confirmedByStudent: boolean; confirmedAt: string | null; guardianConfirmed: boolean }[]
  certificates: { id: string; mentorId: string; mentorName: string; collegeName: string; code: string; issuedAt: string; periodStart: string; periodEnd: string; totalHours: number; totalSessions: number; studentsCount: number; signedBy: string; revoked: boolean; publicOptIn: boolean }[]
}

export const DEMO_PIN = '111111'
export const SAMPLE_CERT_CODE = 'TB-DEMO-7K2P'

export function uid(): string {
  return crypto.randomUUID()
}

export function weekStart(now = new Date()): string {
  const day = now.getUTCDay()
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  monday.setUTCDate(monday.getUTCDate() - ((day + 6) % 7))
  return monday.toISOString().slice(0, 10)
}

function profile(partial: Profile): Profile {
  return partial
}

export function createInitialDemo(now = new Date()): DemoDb {
  const profiles: Profile[] = [
    profile({ id: IDS.meera, role: 'mentor', displayName: 'Meera', username: null, language: 'en', classLevel: null, collegeName: 'RV College of Engineering', verified: true, status: 'active', researchCode: 'RMEERA1' }),
    profile({ id: IDS.anita, role: 'guardian', displayName: 'Anita', username: null, language: 'en', classLevel: null, collegeName: null, verified: false, status: 'active', researchCode: 'RANITA1' }),
    profile({ id: IDS.dev, role: 'student', displayName: 'Dev', username: 'dev', language: 'en', classLevel: 8, collegeName: null, verified: false, status: 'active', researchCode: 'R4F91A' }),
  ]
  const links = [{ guardianId: IDS.anita, studentId: IDS.dev }]
  const consents = CONSENT_PURPOSES.map((purpose) => ({
    id: uid(),
    guardianId: IDS.anita,
    studentId: IDS.dev,
    purpose,
    grantedAt: now.toISOString(),
    withdrawnAt: null,
  }))
  const pages = [
    { text: PLANT_PAGE, subject: 'Science', language: 'en' as const, topic: 'Water' },
    { text: FRACTION_PAGE, subject: 'Maths', language: 'en' as const, topic: 'Fractions' },
    { text: KANNADA_PAGE, subject: 'Science', language: 'kn' as const, topic: 'ಸಸ್ಯ' },
  ]
  const sources: DemoDb['sources'] = []
  const quizzes: DemoDb['quizzes'] = []
  const questions: DemoQuestion[] = []
  for (const page of pages) {
    const settings: GenOptions = { classLevel: 8, subject: page.subject, language: page.language, count: 5, difficulty: 'easy' }
    const built = assembleQuiz(page.text, settings)
    const sourceId = uid()
    const quizId = uid()
    sources.push({
      id: sourceId,
      studentId: IDS.dev,
      text: page.text,
      language: page.language,
      classLevel: 8,
      subject: page.subject,
      imageDeletedAt: now.toISOString(),
      createdAt: now.toISOString(),
    })
    quizzes.push({
      id: quizId,
      sourceId,
      createdBy: IDS.dev,
      settings,
      pipeline: { characters: normaliseText(page.text).length, kept: built.draft.questions.length, dropped: built.dropped, cacheHit: false, input: 'paste' },
      reviewStatus: 'approved',
      assigned: false,
      createdAt: now.toISOString(),
    })
    built.draft.questions.forEach((question, index) => {
      questions.push({ ...question, id: uid(), quizId, position: index + 1, simpler: null, topic: page.topic })
    })
  }
  const water = questions.find((question) => question.topic === 'Water')
  const fractions = questions.find((question) => question.topic === 'Fractions')
  const weakFlags = [true, true, true, true, false, false, false, false, false, false]
  const weekSlots = [5, 5, 4, 4, 3, 3, 2, 2, 1, 0]
  const attempts: DemoDb['attempts'] = []
  const responses: DemoDb['responses'] = []
  for (const [topicQuestion, flags] of [
    [water, weakFlags],
    [fractions, weakFlags],
  ] as const) {
    if (!topicQuestion) continue
    flags.forEach((correct, index) => {
      const weeksAgo = weekSlots[index] ?? 0
      const when = new Date(now.getTime() - weeksAgo * 7 * 86_400_000 - index * 60_000)
      let attempt = attempts.find((item) => item.quizId === topicQuestion.quizId && item.finishedAt?.slice(0, 10) === when.toISOString().slice(0, 10))
      if (!attempt) {
        attempt = { id: uid(), quizId: topicQuestion.quizId, studentId: IDS.dev, startedAt: when.toISOString(), finishedAt: when.toISOString(), score: null, minutes: 8 }
        attempts.push(attempt)
      }
      responses.push({
        id: uid(),
        attemptId: attempt.id,
        questionId: topicQuestion.id,
        answer: correct ? topicQuestion.answer : 'table',
        correct,
        flagged: false,
        answeredAt: when.toISOString(),
      })
    })
  }
  for (const attempt of attempts) {
    const mine = responses.filter((response) => response.attemptId === attempt.id)
    const right = mine.filter((response) => response.correct).length
    attempt.score = mine.length ? Math.round((right / mine.length) * 100) : 0
  }
  const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const readings: DemoDb['readings'] = []
  for (let step = 0; step < 24; step += 1) {
    const hoursAgo = 72 - step * 3
    readings.push({
      id: uid(),
      deviceId,
      takenAt: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(),
      temperatureC: 22 + (step % 5),
      humidityPct: 40 + (step % 10),
      lightPct: 10 + step * 2,
      soilPct: 18 + (step % 4),
    })
  }
  readings.push({
    id: uid(),
    deviceId,
    takenAt: new Date(now.getTime() - 20 * 60_000).toISOString(),
    temperatureC: 27,
    humidityPct: 55,
    lightPct: 80,
    soilPct: 22,
  })
  const sessions: DemoDb['sessions'] = [1, 2, 3, 4].map((day) => ({
    id: uid(),
    mentorId: IDS.meera,
    studentId: IDS.dev,
    startedAt: new Date(now.getTime() - day * 2 * 86_400_000).toISOString(),
    minutes: 180,
    topics: 'Water, Fractions',
    confirmedByStudent: true,
    confirmedAt: new Date(now.getTime() - day * 2 * 86_400_000).toISOString(),
    guardianConfirmed: false,
  }))
  sessions.push({
    id: uid(),
    mentorId: IDS.meera,
    studentId: IDS.dev,
    startedAt: new Date(now.getTime() - 86_400_000).toISOString(),
    minutes: 90,
    topics: 'ಸಸ್ಯ',
    confirmedByStudent: false,
    confirmedAt: null,
    guardianConfirmed: false,
  })
  return {
    profiles,
    links,
    consents,
    assignments: [{ mentorId: IDS.meera, studentId: IDS.dev, active: true }],
    sources,
    quizzes,
    questions,
    attempts,
    responses,
    cards: [water, fractions].filter((question) => question !== undefined).map((question) => ({
      studentId: IDS.dev,
      questionId: question.id,
      box: 1 as const,
      nextReviewAt: new Date(now.getTime() - 3_600_000).toISOString(),
      correctStreak: 0,
      retired: false,
      flagged: false,
    })),
    notes: [{ id: uid(), mentorId: IDS.meera, studentId: IDS.dev, note: 'Ask Dev to point at the sentence and say it in their own words.', createdAt: now.toISOString() }],
    goals: [{ studentId: IDS.dev, mentorId: IDS.meera, weekStart: weekStart(now), target: 3 }],
    curiosity: Array.from({ length: 12 }, (_, index) => ({
      id: uid(),
      studentId: IDS.dev,
      question: `Sample wonder ${index + 1}: why does this happen in the lesson?`,
      answer: 'A short sample answer to check with your mentor. (water)',
      saved: true,
      experiment: null,
      createdAt: new Date(now.getTime() - (12 - index) * 86_400_000).toISOString(),
    })),
    assessments: [
      { id: uid(), studentId: IDS.dev, chapter: 'Plant water', kind: 'pre', score: 40, minutes: 15, takenAt: new Date(now.getTime() - 21 * 86_400_000).toISOString() },
      { id: uid(), studentId: IDS.dev, chapter: 'Plant water', kind: 'post', score: 80, minutes: 12, takenAt: new Date(now.getTime() - 2 * 86_400_000).toISOString() },
      { id: uid(), studentId: IDS.dev, chapter: 'Fractions', kind: 'pre', score: 45, minutes: 18, takenAt: new Date(now.getTime() - 20 * 86_400_000).toISOString() },
      { id: uid(), studentId: IDS.dev, chapter: 'Fractions', kind: 'post', score: 70, minutes: 16, takenAt: new Date(now.getTime() - 3 * 86_400_000).toISOString() },
    ],
    alerts: [],
    events: [{ studentId: IDS.dev, at: new Date(now.getTime() - 2 * 86_400_000).toISOString(), outcome: 'generated' }],
    devices: [{ id: deviceId, ownerStudentId: IDS.dev, mentorId: IDS.meera, name: 'Garden pot', active: true, createdAt: new Date(now.getTime() - 4 * 86_400_000).toISOString() }],
    readings,
    sessions,
    certificates: [{
      id: uid(),
      mentorId: IDS.meera,
      mentorName: 'Meera',
      collegeName: 'RV College of Engineering',
      code: SAMPLE_CERT_CODE,
      issuedAt: now.toISOString(),
      periodStart: new Date(now.getTime() - 21 * 86_400_000).toISOString().slice(0, 10),
      periodEnd: now.toISOString().slice(0, 10),
      totalHours: 12,
      totalSessions: 4,
      studentsCount: 1,
      signedBy: 'Sample coordinator',
      revoked: false,
      publicOptIn: true,
    }],
  }
}

export function profileById(db: DemoDb, id: string): Profile | undefined {
  return db.profiles.find((item) => item.id === id)
}

export function consentActive(db: DemoDb, studentId: string): boolean {
  return CONSENT_PURPOSES.every((purpose) =>
    db.consents.some((consent) => consent.studentId === studentId && consent.purpose === purpose && consent.grantedAt && !consent.withdrawnAt),
  )
}

function touchConsent(db: DemoDb, studentId: string): DemoDb {
  const active = consentActive(db, studentId)
  return {
    ...db,
    profiles: db.profiles.map((item) =>
      item.id === studentId && item.status !== 'deletion_requested'
        ? { ...item, status: active ? 'active' : 'pending_consent' }
        : item,
    ),
  }
}

export interface MadeQuiz {
  db: DemoDb
  quizId?: string
  error?: string
  safety?: 'self_harm' | 'blocked' | 'personal'
}

export function makeQuiz(
  db: DemoDb,
  actorId: string,
  studentId: string,
  text: string,
  options: GenOptions,
  input: Pipeline['input'],
  now = new Date(),
): MadeQuiz {
  const safety = classifyInput(text)
  if (safety === 'self_harm') {
    return {
      safety,
      db: {
        ...db,
        alerts: [...db.alerts, { id: uid(), studentId, kind: 'self_harm', createdAt: now.toISOString(), seenAt: null }],
        events: [...db.events, { studentId, at: now.toISOString(), outcome: 'blocked' }],
      },
    }
  }
  if (safety !== 'ok') {
    return { db, safety, error: safety === 'personal' ? 'personal' : 'blocked' }
  }
  if (normaliseText(text).length < 200) {
    return { db, error: 'short' }
  }
  const used = db.events.filter((event) => event.studentId === studentId && event.at.slice(0, 10) === now.toISOString().slice(0, 10)).length
  if (overDailyLimit(used)) return { db, error: 'limit' }
  const built = assembleQuiz(text, options)
  if (built.draft.questions.length === 0) return { db, error: 'empty' }
  const sourceId = uid()
  const quizId = uid()
  const questions: DemoQuestion[] = built.draft.questions.map((question, index) => ({
    ...question,
    id: uid(),
    quizId,
    position: index + 1,
    simpler: null,
  }))
  return {
    quizId,
    db: {
      ...db,
      sources: [
        ...db.sources,
        {
          id: sourceId,
          studentId,
          text,
          language: options.language,
          classLevel: options.classLevel,
          subject: options.subject,
          imageDeletedAt: input === 'scan' ? now.toISOString() : null,
          createdAt: now.toISOString(),
        },
      ],
      quizzes: [
        ...db.quizzes,
        {
          id: quizId,
          sourceId,
          createdBy: actorId,
          settings: options,
          pipeline: {
            characters: normaliseText(text).length,
            kept: questions.length,
            dropped: built.dropped,
            cacheHit: false,
            input,
          },
          reviewStatus: 'pending',
          assigned: input === 'mentor',
          createdAt: now.toISOString(),
        },
      ],
      questions: [...db.questions, ...questions],
      events: [...db.events, { studentId, at: now.toISOString(), outcome: 'generated' }],
    },
  }
}

export function recordAttempt(
  db: DemoDb,
  studentId: string,
  quizId: string,
  answers: { questionId: string; answer: string; correct: boolean; flagged: boolean }[],
  minutes: number,
  now = new Date(),
): { db: DemoDb; attemptId: string } {
  const attemptId = uid()
  const score = answers.length ? Math.round((answers.filter((item) => item.correct).length / answers.length) * 100) : 0
  let cards = db.cards
  for (const answer of answers) {
    const existing = cards.find((card) => card.studentId === studentId && card.questionId === answer.questionId) ?? null
    const next = scheduleAfterAnswer(existing, answer.correct, answer.flagged, now)
    cards = cards.filter((card) => !(card.studentId === studentId && card.questionId === answer.questionId))
    if (next) cards = [...cards, { studentId, questionId: answer.questionId, ...next }]
  }
  const quiz = db.quizzes.find((item) => item.id === quizId)
  const source = db.sources.find((item) => item.id === quiz?.sourceId)
  return {
    attemptId,
    db: {
      ...db,
      cards,
      attempts: [
        ...db.attempts,
        {
          id: attemptId,
          quizId,
          studentId,
          startedAt: new Date(now.getTime() - minutes * 60_000).toISOString(),
          finishedAt: now.toISOString(),
          score,
          minutes,
        },
      ],
      responses: [
        ...db.responses,
        ...answers.map((answer) => ({
          id: uid(),
          attemptId,
          questionId: answer.questionId,
          answer: answer.answer,
          correct: answer.correct,
          flagged: answer.flagged,
          answeredAt: now.toISOString(),
        })),
      ],
      assessments: [
        ...db.assessments,
        {
          id: uid(),
          studentId,
          chapter: source?.subject ?? 'Quiz',
          kind: 'generated',
          score,
          minutes,
          takenAt: now.toISOString(),
        },
      ],
    },
  }
}

export function saveSimpler(db: DemoDb, questionId: string, language: Language): DemoDb {
  return {
    ...db,
    questions: db.questions.map((question) =>
      question.id === questionId
        ? { ...question, simpler: simplifyExplanation(question.explanation, language, question.answer) }
        : question,
    ),
  }
}

export function askWhy(db: DemoDb, studentId: string, question: string, language: Language, now = new Date()): { db: DemoDb; message: string; id?: string } {
  const result = answerWhy(question, language)
  if (result.kind === 'self_harm') {
    return {
      message: SELF_HARM_MESSAGE,
      db: { ...db, alerts: [...db.alerts, { id: uid(), studentId, kind: 'self_harm', createdAt: now.toISOString(), seenAt: null }] },
    }
  }
  if (result.kind === 'personal') return { db, message: 'I do not keep phone numbers, addresses, or passwords.' }
  if (result.kind === 'blocked') return { db, message: 'I can only help with school topics from your page.' }
  const id = uid()
  return {
    id,
    message: result.answer,
    db: {
      ...db,
      curiosity: [
        ...db.curiosity,
        { id, studentId, question, answer: result.answer, saved: true, experiment: result.experiment, createdAt: now.toISOString() },
      ],
    },
  }
}

export function fileReport(db: DemoDb, studentId: string, now = new Date()): DemoDb {
  return { ...db, alerts: [...db.alerts, { id: uid(), studentId, kind: 'report', createdAt: now.toISOString(), seenAt: null }] }
}

export function editQuestion(db: DemoDb, questionId: string, patch: Pick<QuizQuestion, 'prompt' | 'answer' | 'explanation'>): { db: DemoDb; error?: string } {
  const current = db.questions.find((question) => question.id === questionId)
  if (!current) return { db, error: 'missing' }
  const source = db.sources.find((item) => item.id === db.quizzes.find((quiz) => quiz.id === current.quizId)?.sourceId)
  const next = { ...current, ...patch }
  const classLevel = source?.classLevel ?? 8
  const problem = validateQuestion(next, source?.text ?? '', classLevel)
  if (problem) return { db, error: problem }
  return { db: { ...db, questions: db.questions.map((question) => (question.id === questionId ? next : question)) } }
}

export function approveQuiz(db: DemoDb, quizId: string): DemoDb {
  return { ...db, quizzes: db.quizzes.map((quiz) => (quiz.id === quizId ? { ...quiz, reviewStatus: 'approved' } : quiz)) }
}

export function addNote(db: DemoDb, mentorId: string, studentId: string, note: string, now = new Date()): DemoDb {
  return { ...db, notes: [...db.notes, { id: uid(), mentorId, studentId, note, createdAt: now.toISOString() }] }
}

export function setGoal(db: DemoDb, mentorId: string, studentId: string, target: number, now = new Date()): DemoDb {
  const start = weekStart(now)
  const goals = db.goals.filter((goal) => !(goal.studentId === studentId && goal.weekStart === start))
  return { ...db, goals: [...goals, { studentId, mentorId, weekStart: start, target }] }
}

export function logWorksheet(db: DemoDb, studentId: string, chapter: string, score: number, minutes: number, kind: AssessmentKind, now = new Date()): DemoDb {
  return { ...db, assessments: [...db.assessments, { id: uid(), studentId, chapter, kind, score, minutes, takenAt: now.toISOString() }] }
}

export function setLanguage(db: DemoDb, userId: string, language: Language): DemoDb {
  return { ...db, profiles: db.profiles.map((item) => (item.id === userId ? { ...item, language } : item)) }
}

export function verifyMentor(db: DemoDb, mentorId: string, collegeName: string, verified: boolean): DemoDb {
  return {
    ...db,
    profiles: db.profiles.map((item) => (item.id === mentorId ? { ...item, collegeName, verified } : item)),
  }
}

export function setAssignment(db: DemoDb, mentorId: string, studentId: string, active: boolean): DemoDb {
  const rest = db.assignments.filter((item) => !(item.mentorId === mentorId && item.studentId === studentId))
  return { ...db, assignments: [...rest, { mentorId, studentId, active }] }
}

export function linkGuardian(db: DemoDb, guardianId: string, studentId: string): DemoDb {
  if (db.links.some((link) => link.guardianId === guardianId && link.studentId === studentId)) return db
  return { ...db, links: [...db.links, { guardianId, studentId }] }
}

export function grantConsent(db: DemoDb, guardianId: string, studentId: string, purpose: string, grant: boolean, now = new Date()): DemoDb {
  const consents = db.consents.map((consent) => {
    if (consent.guardianId !== guardianId || consent.studentId !== studentId || consent.purpose !== purpose) return consent
    if (!grant) return { ...consent, withdrawnAt: now.toISOString() }
    return consent
  })
  const next = { ...db, consents }
  if (grant && !next.consents.some((consent) => consent.guardianId === guardianId && consent.studentId === studentId && consent.purpose === purpose && consent.grantedAt && !consent.withdrawnAt)) {
    next.consents = [...next.consents, { id: uid(), guardianId, studentId, purpose, grantedAt: now.toISOString(), withdrawnAt: null }]
  }
  return touchConsent(next, studentId)
}

export function withdrawAll(db: DemoDb, guardianId: string, studentId: string, now = new Date()): DemoDb {
  const consents = db.consents.map((consent) =>
    consent.guardianId === guardianId && consent.studentId === studentId && !consent.withdrawnAt
      ? { ...consent, withdrawnAt: now.toISOString() }
      : consent,
  )
  return touchConsent({ ...db, consents }, studentId)
}

export function requestDeletion(db: DemoDb, studentId: string): DemoDb {
  const drop = <T extends { studentId: string }>(rows: T[]) => rows.filter((row) => row.studentId !== studentId)
  const sourceIds = new Set(db.sources.filter((source) => source.studentId === studentId).map((source) => source.id))
  const quizIds = new Set(db.quizzes.filter((quiz) => sourceIds.has(quiz.sourceId)).map((quiz) => quiz.id))
  return {
    ...db,
    profiles: db.profiles.filter((item) => item.id !== studentId),
    links: db.links.filter((link) => link.studentId !== studentId),
    consents: drop(db.consents),
    assignments: db.assignments.filter((item) => item.studentId !== studentId),
    sources: drop(db.sources),
    quizzes: db.quizzes.filter((quiz) => !quizIds.has(quiz.id)),
    questions: db.questions.filter((question) => !quizIds.has(question.quizId)),
    attempts: drop(db.attempts),
    responses: db.responses.filter((response) => db.attempts.some((attempt) => attempt.id === response.attemptId && attempt.studentId !== studentId) || false),
    cards: drop(db.cards),
    notes: drop(db.notes),
    goals: drop(db.goals),
    curiosity: drop(db.curiosity),
    assessments: drop(db.assessments),
    alerts: drop(db.alerts),
    events: drop(db.events),
    devices: db.devices.filter((device) => device.ownerStudentId !== studentId),
    readings: db.readings.filter((reading) => db.devices.some((device) => device.id === reading.deviceId && device.ownerStudentId !== studentId)),
    sessions: db.sessions.filter((session) => session.studentId !== studentId),
    certificates: db.certificates,
  }
}

export function confirmSession(db: DemoDb, sessionId: string, who: 'student' | 'guardian', pin?: string): { db: DemoDb; error?: string } {
  if (who === 'student' && pin !== DEMO_PIN) return { db, error: 'That PIN is not right.' }
  const now = new Date().toISOString()
  return {
    db: {
      ...db,
      sessions: db.sessions.map((session) => {
        if (session.id !== sessionId) return session
        if (who === 'student') return { ...session, confirmedByStudent: true, confirmedAt: now }
        return { ...session, guardianConfirmed: true }
      }),
    },
  }
}

export function createStudent(db: DemoDb, username: string, displayName: string, classLevel: number, language: Language): { db: DemoDb; error?: string; id?: string } {
  if (!/^[a-z][a-z0-9]{2,15}$/.test(username)) return { db, error: 'username' }
  if (db.profiles.some((item) => item.username === username)) return { db, error: 'taken' }
  const id = uid()
  const profileRow: Profile = {
    id,
    role: 'student',
    displayName,
    username,
    language,
    classLevel,
    collegeName: null,
    verified: false,
    status: 'pending_consent',
    researchCode: `R${id.slice(0, 6).toUpperCase()}`,
  }
  return { id, db: { ...db, profiles: [...db.profiles, profileRow] } }
}

export function answersMatch(question: QuizQuestion, given: string): boolean {
  if (question.type === 'true_false') return given === question.answer
  return normaliseText(given).toLowerCase() === normaliseText(question.answer).toLowerCase()
}

export { SELF_HARM_MESSAGE }
