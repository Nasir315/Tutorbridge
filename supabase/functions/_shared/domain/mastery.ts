import { WEAK_THRESHOLD, WEAK_WINDOW } from './limits.ts'

export type MasteryLabel = 'still_learning' | 'weak' | 'steady'

export function accuracy(correctFlags: boolean[]): number {
  const window = correctFlags.slice(-WEAK_WINDOW)
  if (window.length === 0) return 0
  return window.filter(Boolean).length / window.length
}

/** Weak only after 10 answers, when fewer than 6 of those 10 are right. */
export function isWeak(correctFlags: boolean[]): boolean {
  if (correctFlags.length < WEAK_WINDOW) return false
  return accuracy(correctFlags) < WEAK_THRESHOLD
}

export function masteryLabel(correctFlags: boolean[]): MasteryLabel {
  if (correctFlags.length < WEAK_WINDOW) return 'still_learning'
  return isWeak(correctFlags) ? 'weak' : 'steady'
}

export function masteryPlain(correctFlags: boolean[]): string {
  const label = masteryLabel(correctFlags)
  if (label === 'still_learning') {
    return `Still learning. ${correctFlags.length} of 10 answers so far. A topic is called weak only after 10 answers, when fewer than 6 are right.`
  }
  const right = correctFlags.slice(-WEAK_WINDOW).filter(Boolean).length
  if (label === 'weak') {
    return `Weak topic. ${right} of the last 10 answers were right. Fewer than 6 means it needs another look.`
  }
  return `Steady. ${right} of the last 10 answers were right.`
}

export interface Badge {
  id: 'first_quiz' | 'five_quizzes' | 'practiced_again'
  label: string
}

export function effortBadges(quizzesFinished: number, revisionsDone: number): Badge[] {
  const badges: Badge[] = []
  if (quizzesFinished >= 1) badges.push({ id: 'first_quiz', label: 'You finished a quiz' })
  if (quizzesFinished >= 5) badges.push({ id: 'five_quizzes', label: 'You finished 5 quizzes' })
  if (revisionsDone >= 1) badges.push({ id: 'practiced_again', label: 'You practiced again' })
  return badges
}
