export interface ReviewState {
  box: 1 | 2 | 3
  nextReviewAt: string | null
  correctStreak: number
  retired: boolean
  flagged: boolean
}

export function addDays(now: Date, days: number): string {
  const next = new Date(now.getTime())
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString()
}

/**
 * Wrong or flagged: back to box 1, due in 1 day.
 * A correct review moves 1 day -> 3 days -> 7 days.
 * The third correct answer retires the card.
 * A correct answer that was never wrong and never flagged does not enter the box.
 */
export function scheduleAfterAnswer(
  existing: ReviewState | null,
  correct: boolean,
  flagged: boolean,
  now: Date,
): ReviewState | null {
  if (!existing && correct && !flagged) return null
  if (!correct || flagged) {
    return {
      box: 1,
      nextReviewAt: addDays(now, 1),
      correctStreak: 0,
      retired: false,
      flagged,
    }
  }
  const streak = (existing?.correctStreak ?? 0) + 1
  if (streak >= 3) {
    return { box: 3, nextReviewAt: null, correctStreak: 3, retired: true, flagged: false }
  }
  if (!existing || existing.box <= 1) {
    return { box: 2, nextReviewAt: addDays(now, 3), correctStreak: streak, retired: false, flagged: false }
  }
  return { box: 3, nextReviewAt: addDays(now, 7), correctStreak: streak, retired: false, flagged: false }
}

export function isDue(card: ReviewState, now: Date): boolean {
  if (card.retired || !card.nextReviewAt) return false
  return new Date(card.nextReviewAt).getTime() <= now.getTime()
}
