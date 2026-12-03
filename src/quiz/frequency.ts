import { ZIPF_BUCKETS } from './data/wordFrequency'

/**
 * How common a word is in everyday English, as a Zipf value:
 * about 7 for "the", 5 for "water", 3 for "photosynthesis". Words not in the list count as rare.
 */
const ZIPF = new Map<string, number>()
for (const [bucket, words] of Object.entries(ZIPF_BUCKETS)) {
  for (const word of words.split(' ')) ZIPF.set(word, Number(bucket) / 10)
}

/** Words outside the top 25,000 are rarer than everything in the list. */
export const RARE_ZIPF = 2.6

export function zipf(word: string): number {
  const lower = word.toLowerCase()
  const direct = ZIPF.get(lower)
  if (direct !== undefined) return direct
  // Try simple plural and verb endings, so "kilometres" counts as common as "kilometre".
  for (const stem of [lower.replace(/ies$/, 'y'), lower.replace(/es$/, ''), lower.replace(/s$/, '')]) {
    const value = ZIPF.get(stem)
    if (stem !== lower && value !== undefined) return value
  }
  return RARE_ZIPF
}

/** "Inverse document frequency" from the background list: high for rare words, near zero for "the". */
export function idf(word: string): number {
  return Math.max(0, 7.2 - zipf(word))
}
