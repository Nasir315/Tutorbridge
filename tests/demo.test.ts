import { describe, expect, it } from 'vitest'
import { validateQuiz } from '../supabase/functions/_shared/domain/validateQuiz.ts'
import { fitWithin } from '../src/features/capture/compressImage.ts'
import { shouldQueue } from '../src/features/pwa/uploadQueue.ts'
import { createInitialDemo } from '../src/state/model.ts'

describe('demo data and phone helpers', () => {
  it('ships a sample quiz that matches the made-up page', () => {
    const db = createInitialDemo(new Date('2026-06-01T00:00:00.000Z'))
    const source = db.sources[0]!
    const quiz = db.quizzes[0]!
    const questions = db.questions.filter((question) => question.quizId === quiz.id)
    expect(questions.length).toBeGreaterThanOrEqual(5)
    expect(validateQuiz({ questions }, source.text, source.classLevel).ok).toBe(true)
    expect(db.cards.some((card) => card.nextReviewAt && card.nextReviewAt < '2026-06-01T00:00:00.000Z')).toBe(true)
    expect(db.profiles.find((profile) => profile.displayName === 'Dev')?.classLevel).toBe(8)
    expect(db.curiosity).toHaveLength(12)
    expect(db.certificates[0]?.code).toBe('TB-DEMO-7K2P')
    expect(db.sources).toHaveLength(3)
  })

  it('fits a photo inside 1600px and queues uploads only when live and offline', () => {
    expect(fitWithin(3000, 1500)).toEqual({ width: 1600, height: 800 })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
    expect(shouldQueue(false, false)).toBe(true)
    expect(shouldQueue(false, true)).toBe(false)
    expect(shouldQueue(true, false)).toBe(false)
  })
})
