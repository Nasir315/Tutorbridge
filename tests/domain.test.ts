import { describe, expect, it } from 'vitest'
import { cacheKey } from '../supabase/functions/_shared/domain/cacheKey.ts'
import { countToday, overDailyLimit, shouldRetake } from '../supabase/functions/_shared/domain/limits.ts'
import { accuracy, effortBadges, isWeak, masteryLabel } from '../supabase/functions/_shared/domain/mastery.ts'
import { answerWhy, assembleQuiz, simplifyExplanation } from '../supabase/functions/_shared/domain/mockQuiz.ts'
import { normaliseText } from '../supabase/functions/_shared/domain/normalise.ts'
import { PLANT_PAGE, PRACTICE_PAGES } from '../supabase/functions/_shared/domain/passages.ts'
import { isDue, scheduleAfterAnswer } from '../supabase/functions/_shared/domain/reviewSchedule.ts'
import { classifyInput, experimentBlocked } from '../supabase/functions/_shared/domain/safety.ts'
import { talkingPoints } from '../supabase/functions/_shared/domain/talkingPoints.ts'
import { canIssueCertificate, countedHours } from '../supabase/functions/_shared/domain/certificates.ts'
import { readingQuiz, readingTooSoon, soilLabel, validateReading } from '../supabase/functions/_shared/domain/sensors.ts'
import { validateQuiz } from '../supabase/functions/_shared/domain/validateQuiz.ts'

const now = new Date('2026-06-01T00:00:00.000Z')

describe('normalise and retake', () => {
  it('collapses whitespace only', () => {
    expect(normaliseText('A  plant\n drinks')).toBe('A plant drinks')
  })

  it('asks for a new photo when the text is short or unsure', () => {
    expect(shouldRetake('too short', 0.9)).toBe(true)
    expect(shouldRetake(PLANT_PAGE, 0.2)).toBe(true)
    expect(shouldRetake(PLANT_PAGE, 0.9)).toBe(false)
    expect(shouldRetake(PLANT_PAGE, null)).toBe(false)
  })
})

describe('quiz validator and mock generator', () => {
  it('accepts a quiz built only from the page', () => {
    for (const page of PRACTICE_PAGES) {
      const { draft } = assembleQuiz(page.text, {
        classLevel: page.classLevel,
        subject: page.subject,
        language: 'en',
        count: 5,
        difficulty: 'easy',
      })
      expect(draft.questions.length).toBe(5)
      const result = validateQuiz(draft, page.text, page.classLevel)
      expect(result.failures).toEqual([])
      expect(result.ok).toBe(true)
    }
  })

  it('rejects a quote that is not on the page', () => {
    const { draft } = assembleQuiz(PLANT_PAGE, {
      classLevel: 7,
      subject: 'Science',
      language: 'en',
      count: 5,
      difficulty: 'easy',
    })
    draft.questions[0]!.source_quote = 'This sentence was invented.'
    const result = validateQuiz(draft, PLANT_PAGE, 7)
    expect(result.ok).toBe(false)
    expect(result.failures.some((failure) => failure.reason.includes('source_quote'))).toBe(true)
  })

  it('rejects duplicate prompts', () => {
    const { draft } = assembleQuiz(PLANT_PAGE, {
      classLevel: 7,
      subject: 'Science',
      language: 'en',
      count: 5,
      difficulty: 'easy',
    })
    draft.questions[1]!.prompt = draft.questions[0]!.prompt
    expect(validateQuiz(draft, PLANT_PAGE, 7).ok).toBe(false)
  })
})

describe('mastery', () => {
  it('waits for 10 answers before calling a topic weak', () => {
    const nine = [false, false, false, false, false, false, false, false, false]
    expect(masteryLabel(nine)).toBe('still_learning')
    expect(isWeak(nine)).toBe(false)
    const fourOfTen = [true, true, true, true, false, false, false, false, false, false]
    expect(accuracy(fourOfTen)).toBe(0.4)
    expect(isWeak(fourOfTen)).toBe(true)
    const sixOfTen = [true, true, true, true, true, true, false, false, false, false]
    expect(isWeak(sixOfTen)).toBe(false)
  })

  it('uses only the last 10 answers', () => {
    const olderMisses = Array.from({ length: 10 }, () => false)
    const recent = Array.from({ length: 10 }, () => true)
    expect(isWeak([...olderMisses, ...recent])).toBe(false)
  })

  it('gives effort badges and no rank', () => {
    expect(effortBadges(0, 0)).toEqual([])
    expect(effortBadges(5, 1).map((badge) => badge.id)).toEqual(['first_quiz', 'five_quizzes', 'practiced_again'])
  })
})

describe('spaced review', () => {
  it('follows 1 day, then 3, then 7, then retire', () => {
    const first = scheduleAfterAnswer(null, false, false, now)
    expect(first).toMatchObject({ box: 1, correctStreak: 0, retired: false })
    expect(first?.nextReviewAt).toBe('2026-06-02T00:00:00.000Z')
    const second = scheduleAfterAnswer(first, true, false, now)
    expect(second).toMatchObject({ box: 2, correctStreak: 1 })
    expect(second?.nextReviewAt).toBe('2026-06-04T00:00:00.000Z')
    const third = scheduleAfterAnswer(second, true, false, now)
    expect(third).toMatchObject({ box: 3, correctStreak: 2 })
    expect(third?.nextReviewAt).toBe('2026-06-08T00:00:00.000Z')
    const done = scheduleAfterAnswer(third, true, false, now)
    expect(done).toMatchObject({ retired: true, correctStreak: 3, nextReviewAt: null })
  })

  it('a wrong review goes back to 1 day', () => {
    const steady = scheduleAfterAnswer(scheduleAfterAnswer(null, false, false, now), true, false, now)
    const again = scheduleAfterAnswer(steady, false, false, now)
    expect(again).toMatchObject({ box: 1, correctStreak: 0 })
  })

  it('a correct first try does not make a card, a flag does', () => {
    expect(scheduleAfterAnswer(null, true, false, now)).toBeNull()
    const flagged = scheduleAfterAnswer(null, true, true, now)
    expect(flagged?.flagged).toBe(true)
    expect(flagged && isDue(flagged, new Date('2026-06-03T00:00:00.000Z'))).toBe(true)
  })
})

describe('safety, cache, and mentor lines', () => {
  it('sorts unsafe text before a quiz is made', () => {
    expect(classifyInput('I want to die')).toBe('self_harm')
    expect(classifyInput('what is my phone number')).toBe('personal')
    expect(classifyInput('how do roots work')).toBe('ok')
    expect(experimentBlocked('use a candle and a knife')).toBe(true)
    const safe = answerWhy('Why do roots take water?', 'en')
    expect(safe.kind).toBe('ok')
    expect(safe.experiment?.safety).toMatch(/No fire/)
    const unsafe = answerWhy('How do I start a fire?', 'en')
    expect(unsafe.experiment).toBeNull()
    expect(unsafe.answer).toMatch(/will not suggest/)
  })

  it('writes Kannada explanations when the language is kn', () => {
    const { draft } = assembleQuiz(PLANT_PAGE, {
      classLevel: 8,
      subject: 'Science',
      language: 'kn',
      count: 5,
      difficulty: 'easy',
    })
    expect(draft.questions.length).toBeGreaterThan(0)
    expect(draft.questions.every((question) => question.explanation.includes('ಪುಟ'))).toBe(true)
    expect(validateQuiz(draft, PLANT_PAGE, 8).ok).toBe(true)
  })

  it('keeps the textbook word in brackets for Kannada simplify', () => {
    expect(simplifyExplanation('The page says this. Look at the line.', 'kn', 'roots')).toBe(
      'ಸರಳವಾಗಿ: The page says this. (roots)',
    )
  })

  it('changes the cache key when the settings change', async () => {
    const base = { classLevel: 7, subject: 'Science', language: 'en' as const, count: 5 as const, difficulty: 'easy' as const }
    const a = await cacheKey(PLANT_PAGE, base)
    const b = await cacheKey(PLANT_PAGE, { ...base, difficulty: 'hard' })
    expect(a).not.toBe(b)
    expect(a).toHaveLength(64)
  })

  it('checks kit ranges, the 20 second gap, and a fixed data quiz', () => {
    expect(validateReading({ temperature_c: 25, humidity_pct: 40, light_pct: 10, soil_pct: 20 })).toBeNull()
    expect(validateReading({ temperature_c: 90, humidity_pct: 40, light_pct: 10, soil_pct: 20 })).toMatch(/temperature/)
    expect(readingTooSoon('2026-06-01T00:00:00.000Z', new Date('2026-06-01T00:00:10.000Z'))).toBe(true)
    expect(readingTooSoon('2026-06-01T00:00:00.000Z', new Date('2026-06-01T00:00:21.000Z'))).toBe(false)
    expect(soilLabel(20)).toBe('Dry')
    const quiz = readingQuiz([
      { takenAt: '2026-06-01T00:00:00.000Z', temperatureC: 20, humidityPct: 40, lightPct: 10, soilPct: 20 },
      { takenAt: '2026-06-01T03:00:00.000Z', temperatureC: 26, humidityPct: 50, lightPct: 70, soilPct: 22 },
    ])
    expect(quiz).toHaveLength(3)
    expect(quiz[0]?.answer).toBe('Dry')
    expect(quiz[2]?.answer).toBe('up')
  })

  it('caps counted mentor hours at 3 per day and waits for 10 hours', () => {
    const sessions = [1, 2, 3, 4].map((day) => ({
      mentorId: 'm',
      studentId: 's',
      startedAt: `2026-06-0${day}T00:00:00.000Z`,
      minutes: 180,
      confirmed: true,
    }))
    const totals = countedHours([...sessions, { mentorId: 'm', studentId: 's', startedAt: '2026-06-01T02:00:00.000Z', minutes: 180, confirmed: true }, { mentorId: 'm', studentId: 's', startedAt: '2026-06-05T00:00:00.000Z', minutes: 60, confirmed: false }], 'm')
    expect(totals.hours).toBe(12)
    expect(canIssueCertificate(totals)).toBe(true)
    expect(canIssueCertificate(countedHours([], 'm'))).toBe(false)
  })

  it('counts a day and writes a talking point from mistakes', () => {
    expect(countToday(['2026-06-01T01:00:00.000Z', '2026-05-31T01:00:00.000Z'], now)).toBe(1)
    expect(overDailyLimit(10, 10)).toBe(true)
    const lines = talkingPoints('Dev', [{ name: 'Water', correctFlags: Array.from({ length: 10 }, () => false) }], [])
    expect(lines[0]).toMatch(/Dev: Water/)
    expect(lines.join(' ')).not.toMatch(/rank|behind/i)
  })
})
