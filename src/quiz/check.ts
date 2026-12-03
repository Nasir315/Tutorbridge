import { isNumberWord, levenshtein, singular } from './words'

export type CheckResult = 'correct' | 'close' | 'wrong'

export function normaliseAnswer(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9'., -]/g, '')
    .replace(/^[\s'".,-]+|[\s'".,-]+$/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * Forgiving check for a typed answer.
 * Case and spaces never matter, plurals count, and one small typo is fine for words of 5+ letters.
 * "close" means right with a spelling slip, so it still counts as correct.
 */
export function checkAnswer(typed: string, answer: string): CheckResult {
  const given = normaliseAnswer(typed)
  const expected = normaliseAnswer(answer)
  if (!given) return 'wrong'
  if (given === expected) return 'correct'
  if (isNumberWord(expected)) return given.replace(/,/g, '') === expected.replace(/,/g, '') ? 'correct' : 'wrong'
  if (singular(given) === singular(expected)) return 'correct'
  if (expected.length >= 5) {
    if (levenshtein(given, expected) <= 1 || levenshtein(singular(given), singular(expected)) <= 1) return 'close'
  }
  return 'wrong'
}
