import { pickChoices, type KeyWord } from './choices'
import { cleanText, isUsableSentence, splitSentences, tokenize, type Token } from './text'
import { STOPWORDS, hash, isNumberWord, singular } from './words'

export interface Question {
  id: string
  /** The full sentence from the passage, used as evidence after answering. */
  sentence: string
  before: string
  answer: string
  after: string
  /** The answer plus up to three other key words from the same passage. */
  choices: string[]
}

export interface Quiz {
  title: string
  passage: string
  questions: Question[]
}

interface Candidate {
  token: Token
  key: string
  score: number
  kind: KeyWord['kind']
  nounLike: boolean
}

const NOUN_CUES = new Set(['the', 'a', 'an', 'of', 'called', 'named', 'by', 'in', 'into', 'from', 'with', 'as', 'and', 'our', 'your', 'their', 'its', 'his', 'her', 'two', 'three', 'four', 'five', 'many', 'some', 'tiny', 'green', 'healthy', 'upper', 'lower'])

const TERM_ENDINGS = /(tion|sion|sis|ment|ity|ism|ogy|phyll|ide|ase|ure|ence|ance|ics|ium|ate|ant|ent|ism|ist)$/
const DEFINES_NEXT = /\b(called|named|known as|termed|is|are|was|were|of|the)\s*$/i

function scoreWord(token: Token, index: number, sentence: string, counts: Map<string, number>, capitalisedKeys: Set<string>): Candidate | null {
  const word = token.text
  const lower = word.toLowerCase()
  const key = singular(word)
  if (isNumberWord(word)) {
    if (word.length < 2 && Number(word) < 10) return null
    return { token, key, score: 3.5 + (/^(1[5-9]|20)\d\d$/.test(word) ? 1 : 0), kind: 'number', nounLike: false }
  }
  if (word.length < 4 || STOPWORDS.has(lower) || STOPWORDS.has(key)) return null
  if (/ly$/.test(lower) && word.length < 9) return null
  if (/['-]/.test(word)) return null

  let score = Math.min(word.length, 12) * 0.45
  const repeats = (counts.get(key) ?? 1) - 1
  score += Math.min(repeats, 3) * 1.2

  const capital = /^[A-Z]/.test(word)
  const midSentenceCapital = capital && index > 0
  const properNoun = midSentenceCapital || (capital && capitalisedKeys.has(key))
  if (properNoun) score += 2
  if (TERM_ENDINGS.test(lower)) score += 1.2
  if (/(ing|ed)$/.test(lower)) score -= 1.6
  const lead = sentence.slice(0, token.start)
  if (/\b(called|named|known as|termed)\s+(?:an?\s+|the\s+)?$/i.test(lead)) score += 4
  else if (DEFINES_NEXT.test(lead)) score += 0.5
  if (index === 0) score -= 1.5
  const previous = sentence.slice(0, token.start).trim().split(/\s+/).pop()?.toLowerCase().replace(/[^a-z]/g, '') ?? ''
  const nounLike = index === 0 || NOUN_CUES.has(previous) || /(tion|sion|sis|ment|ity|ogy|phyll|ure|ence|ance)$/.test(lower)
  return { token, key, score, kind: properNoun ? 'proper' : 'word', nounLike }
}

function candidatesFor(sentence: string, counts: Map<string, number>, capitalisedKeys: Set<string>): Candidate[] {
  const tokens = tokenize(sentence)
  const inSentence = new Map<string, number>()
  for (const token of tokens) inSentence.set(singular(token.text), (inSentence.get(singular(token.text)) ?? 0) + 1)
  const list: Candidate[] = []
  tokens.forEach((token, index) => {
    const candidate = scoreWord(token, index, sentence, counts, capitalisedKeys)
    // A word that shows up twice in one sentence would give its own answer away.
    if (candidate && (inSentence.get(candidate.key) ?? 0) === 1) list.push(candidate)
  })
  return list.sort((a, b) => b.score - a.score)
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
 * Makes fill-in-the-blank questions from a passage using simple rules, with no AI.
 * One blank per sentence, on the most useful key word, aiming for `count` questions.
 */
export function makeQuiz(raw: string, count = 5): Quiz {
  const text = cleanText(raw)
  const allSentences = splitSentences(text)
  const sentences = allSentences.filter(isUsableSentence)

  const counts = new Map<string, number>()
  const capitalisedKeys = new Set<string>()
  const lowerSeen = new Set<string>()
  for (const sentence of allSentences) {
    tokenize(sentence).forEach((token, index) => {
      const key = singular(token.text)
      counts.set(key, (counts.get(key) ?? 0) + 1)
      if (/^[a-z]/.test(token.text)) lowerSeen.add(key)
      if (/^[A-Z]/.test(token.text) && index > 0) capitalisedKeys.add(key)
    })
  }
  for (const key of lowerSeen) capitalisedKeys.delete(key)

  const perSentence = sentences.map((sentence) => candidatesFor(sentence, counts, capitalisedKeys))

  // Every key word in the passage, used for the "show me choices" options.
  const pool = new Map<string, KeyWord>()
  for (const list of perSentence) {
    for (const candidate of list) {
      const existing = pool.get(candidate.key)
      const nounLike = candidate.nounLike || Boolean(existing?.nounLike)
      if (!existing || existing.score < candidate.score) {
        pool.set(candidate.key, { word: candidate.token.text, key: candidate.key, score: candidate.score, kind: candidate.kind, nounLike })
      } else if (nounLike) existing.nounLike = true
    }
  }

  const chosen = new Map<number, Candidate>()
  const usedKeys = new Set<string>()
  let numbers = 0
  while (chosen.size < count) {
    let best: { index: number; candidate: Candidate } | null = null
    for (let index = 0; index < perSentence.length; index += 1) {
      if (chosen.has(index)) continue
      const candidate = perSentence[index].find((item) => !usedKeys.has(item.key) && (item.kind !== 'number' || numbers < 1))
      if (candidate && candidate.score >= 2 && (!best || candidate.score > best.candidate.score)) best = { index, candidate }
    }
    if (!best) break
    const picked = best
    chosen.set(picked.index, picked.candidate)
    usedKeys.add(picked.candidate.key)
    if (picked.candidate.kind === 'number') numbers += 1
  }

  const questions: Question[] = [...chosen.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, candidate]) => {
      const sentence = sentences[index]
      const answer = candidate.token.text
      return {
        id: `q${hash(`${sentence}|${answer}`).toString(36)}`,
        sentence,
        before: sentence.slice(0, candidate.token.start),
        answer,
        after: sentence.slice(candidate.token.end),
        choices: pickChoices(
          { word: answer, key: candidate.key, score: candidate.score, kind: candidate.kind, nounLike: pool.get(candidate.key)?.nounLike ?? candidate.nounLike },
          [...pool.values()],
          sentence,
        ),
      }
    })

  return { title: titleFrom(text, allSentences), passage: text, questions }
}
