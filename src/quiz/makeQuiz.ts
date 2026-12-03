import { pickChoices, type KeyWord } from './choices'
import { MIN_BLANK_SCORE, rankSentences, type RankedWord } from './rank'
import { cleanText, isUsableSentence, splitSentences } from './text'
import { hash } from './words'

export interface Question {
  id: string
  /** The full sentence from the passage, used as evidence after answering. */
  sentence: string
  before: string
  answer: string
  after: string
  /** The answer plus up to three other key words from the same passage. */
  choices: string[]
  /** Why the ranking model picked this word, in plain words. Shown quietly after answering. */
  why?: string
}

export interface Quiz {
  title: string
  passage: string
  questions: Question[]
}

function titleFrom(text: string, sentences: string[]): string {
  // Headings come out of cleanText as short lines ending in a full stop. Skip "Chapter 6" style lines.
  const heading = text
    .split('\n')
    .map((line) => line.replace(/\.$/, '').trim())
    .find((line) => line && line.split(' ').length <= 6 && !/\d/.test(line) && /^[A-Za-z]/.test(line))
  if (heading) return heading
  const first = sentences[0] ?? 'My page'
  return first.split(' ').slice(0, 5).join(' ').replace(/[.,;:]$/, '')
}

/**
 * Makes fill-in-the-blank questions from a passage with the word-ranking model in rank.ts. No AI service.
 * Every word in every sentence is scored, and each chosen sentence hides its best word.
 * Sentences with no good word are skipped, and no word is blanked twice. Aims for `count` questions.
 */
export function makeQuiz(raw: string, count = 5): Quiz {
  const text = cleanText(raw)
  const allSentences = splitSentences(text)
  const sentences = allSentences.filter(isUsableSentence)
  const ranked = rankSentences(sentences)

  // Every ranked word in the passage, used for the "show me choices" options.
  const pool = new Map<string, KeyWord>()
  for (const list of ranked) {
    for (const word of list) {
      const existing = pool.get(word.key)
      if (!existing || existing.score < word.score) {
        pool.set(word.key, { word: word.token.text, key: word.key, score: word.score, kind: word.kind, nounLike: word.pos !== 'adjective' })
      }
    }
  }

  // Strongest sentences pick first, so the best words go to the sentences where they matter most.
  const chosen = new Map<number, RankedWord>()
  const usedKeys = new Set<string>()
  let numbers = 0
  while (chosen.size < count) {
    let best: { index: number; word: RankedWord } | null = null
    for (let index = 0; index < ranked.length; index += 1) {
      if (chosen.has(index)) continue
      const word = ranked[index].find((item) => !usedKeys.has(item.key) && (item.kind !== 'number' || numbers < 2))
      if (word && word.score >= MIN_BLANK_SCORE && (!best || word.score > best.word.score)) best = { index, word }
    }
    if (!best) break
    chosen.set(best.index, best.word)
    usedKeys.add(best.word.key)
    if (best.word.kind === 'number') numbers += 1
  }

  const questions: Question[] = [...chosen.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, word]) => {
      const sentence = sentences[index]
      const answer = word.token.text
      return {
        id: `q${hash(`${sentence}|${answer}`).toString(36)}`,
        sentence,
        before: sentence.slice(0, word.token.start),
        answer,
        after: sentence.slice(word.token.end),
        why: word.reasons.length ? word.reasons.join(', ') : undefined,
        choices: pickChoices(
          { word: answer, key: word.key, score: word.score, kind: word.kind, nounLike: word.pos !== 'adjective' },
          [...pool.values()],
          sentence,
        ),
      }
    })

  return { title: titleFrom(text, allSentences), passage: text, questions }
}
