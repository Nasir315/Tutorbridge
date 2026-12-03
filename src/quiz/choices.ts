import { hash, isNumberWord, levenshtein, seededShuffle, singular } from './words'

export interface KeyWord {
  word: string
  key: string
  score: number
  kind: 'number' | 'proper' | 'word'
  /** Seen after "the", "a", "of", "four" and so on, or at the start of a sentence: probably a naming word. */
  nounLike?: boolean
}

function ending(word: string): string {
  const match = word.toLowerCase().match(/(tion|sion|sis|ment|ity|ogy|ing|ed|er|al|ure|ence|ance|ide|s)$/)
  return match ? match[1] : ''
}

function nearbyNumbers(answer: string): string[] {
  const value = Number(answer.replace(/,/g, ''))
  if (!Number.isFinite(value)) return []
  const isYear = /^(1[5-9]|20)\d\d$/.test(answer)
  const steps = isYear ? [-10, 10, -25, 25, 5] : value >= 100 ? [-value / 2, value / 2, value] : [-1, 1, 2, value]
  return steps
    .map((step) => Math.round(value + step))
    .filter((next) => next > 0 && next !== value)
    .map(String)
}

/**
 * Picks the answer plus three other key words from the same passage that look alike:
 * same kind (number, name or word), similar length and similar ending.
 * Never makes up random words. If the passage is too short, it shows fewer choices.
 */
export function pickChoices(answer: KeyWord, pool: KeyWord[], sentence: string, total = 4): string[] {
  const sentenceKeys = new Set((sentence.match(/[A-Za-z]+|\d+/g) ?? []).map((word) => singular(word)))
  const unlike = (item: KeyWord) =>
    item.key !== answer.key && levenshtein(item.key, answer.key) > 2 && !item.key.startsWith(answer.key) && !answer.key.startsWith(item.key)
  let others = pool.filter((item) => unlike(item) && !sentenceKeys.has(item.key))
  // A very short passage (one sentence) has no other key words, so use the other key words of the sentence itself.
  if (others.length < 2) others = pool.filter(unlike)

  const wanted = total - 1
  let picks: string[]
  if (answer.kind === 'number') {
    picks = others.filter((item) => isNumberWord(item.word)).map((item) => item.word)
    for (const near of nearbyNumbers(answer.word)) {
      if (picks.length >= wanted) break
      if (!picks.includes(near) && !sentenceKeys.has(near)) picks.push(near)
    }
    picks = picks.slice(0, wanted)
  } else {
    const plural = answer.word.toLowerCase() !== answer.key
    const answerEnding = ending(answer.word)
    const ranked = others
      .filter((item) => item.kind !== 'number')
      .map((item) => {
        let similarity = item.score * 0.4
        if (item.kind === answer.kind) similarity += 3
        if (answer.nounLike) similarity += item.nounLike ? 2.5 : -1.5
        if (ending(item.word) === answerEnding && answerEnding) similarity += 1.5
        if ((item.word.toLowerCase() !== item.key) === plural) similarity += 1
        similarity -= Math.abs(item.word.length - answer.word.length) * 0.35
        return { item, similarity }
      })
      .sort((a, b) => b.similarity - a.similarity)
    // Best: words of the same kind that are also naming words like the answer. Fill up from the rest if needed.
    const close = ranked.filter(({ item }) => item.kind === answer.kind && (answer.kind === 'proper' || !answer.nounLike || item.nounLike))
    const rest = ranked.filter((entry) => !close.includes(entry))
    // Names keep their capital letter. Ordinary words are shown in small letters.
    picks = [...close, ...rest].slice(0, wanted).map(({ item }) => (item.kind === 'proper' ? item.word : item.word.toLowerCase()))
  }

  const shown = answer.kind === 'word' ? answer.word.toLowerCase() : answer.word
  return seededShuffle([shown, ...picks], hash(`${sentence}|${answer.word}`))
}
