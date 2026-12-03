import nlp from 'compromise'
import { RARE_ZIPF, idf, zipf } from './frequency'
import { tokenize, type Token } from './text'
import { STOPWORDS, isNumberWord, singular } from './words'

/**
 * The word-ranking model. Every word in every sentence gets a score, and the best word becomes the blank.
 * It runs in the browser with no AI service. The score adds up:
 *  - TF-IDF: how rare the word is in everyday English (from a 25,000-word frequency list), times how often this page uses it.
 *  - TextRank: words that sit next to many other key words on the page are more central (PageRank over a word graph).
 *  - Part of speech (compromise tagger): naming words and numbers only. Describing words only when nothing better exists.
 *  - Bonuses: the word a sentence defines ("X is ...", "called X", "known as X"), the subject of the sentence, names and years.
 * Small words such as "on", "as", "the" and "is" are never scored at all.
 */

export type WordKind = 'number' | 'proper' | 'word'
export type PartOfSpeech = 'noun' | 'proper' | 'number' | 'adjective'

export interface RankedWord {
  token: Token
  /** Lower-case singular form, used to compare words. */
  key: string
  score: number
  kind: WordKind
  pos: PartOfSpeech
  /** Short, child-friendly reasons, e.g. "the sentence defines it". */
  reasons: string[]
}

/** Extra words that are never a good blank, on top of the shared stop-word list. */
const NEVER = new Set(
  `on as at by in of to is are was were be been being am an the a and or but if so than then too very not no nor
  i me my mine we us our ours you your yours he him his she her hers it its they them their theirs this that these those
  who whom whose which what where when why how there here
  do does did done doing has have had having can could may might must shall should will would
  get got gets make makes made take takes took give gives gave go goes went come comes came put puts keep keeps
  say says said tell tells told see sees saw seen show shows showed look looks seem seems help helps let lets
  use uses used using become becomes became find finds found know knows knew known call calls called name named
  include includes including contain contains contained mean means meant also just only even still yet ever
  thing things way ways part parts kind kinds type types lot lots number numbers example examples form forms
  important different same other another such many much more most some any each every all both few several
  first second third last next new old good great big small large little long short high low own main certain
  people person time times year years day days today something someone anything everything nothing
  however therefore although though because since while during after before until unless whether
  nearly almost about around exactly really usually often always never sometimes
  didnt dont doesnt isnt wasnt werent cant wont couldnt shouldnt wouldnt aint im ive youre theyre thats hes shes lets`.split(/\s+/).filter(Boolean),
)

/** Units that make a number worth asking about ("390 kilometres", "90 degrees"). */
const UNITS = /^(km|kilomet|met|cm|mm|kg|gram|litre|liter|degree|percent|per|year|century|centuries|hour|minute|second|volt|amp|ohm|watt|joule|newton|hectare|crore|lakh|rupee|million|billion|thousand|hundred|bc|ad|ce|bce)/i
/** Verbs the tagger sometimes misses ("A quadrilateral has ..."). */
const COMMON_VERBS = /^(is|are|was|were|has|have|had|contains?|means|refers|helps?|makes?|gives?)$/i
const DEFINES_NEXT = /\b(?:called|named|known as|termed|referred to as|defined as)\s+(?:an?\s+|the\s+)?$/i

interface Tagged extends Token {
  tags: Set<string>
}

/** Part-of-speech tags for each word, lined up with our own word positions. */
function tagSentence(sentence: string): Tagged[] {
  const tokens = tokenize(sentence)
  const terms: { start: number; end: number; tags: string[] }[] = []
  const json = nlp(sentence).json({ offset: true, terms: { offset: true } }) as { terms: { offset: { start: number; length: number }; tags: string[] }[] }[]
  for (const part of json) {
    for (const term of part.terms) terms.push({ start: term.offset.start, end: term.offset.start + term.offset.length, tags: term.tags })
  }
  return tokens.map((token) => {
    const term = terms.find((item) => token.start >= item.start && token.start < Math.max(item.end, item.start + 1))
    return { ...token, tags: new Set(term?.tags ?? []) }
  })
}

function partOfSpeech(word: Tagged, index: number, all: Tagged[], sentence: string, names: Set<string>): PartOfSpeech | null {
  const { text, tags } = word
  const lower = text.toLowerCase()
  if (isNumberWord(text)) {
    if (text.length < 2 && Number(text) < 10) return null
    return 'number'
  }
  if (text.length < 3 || NEVER.has(lower) || STOPWORDS.has(lower) || NEVER.has(singular(text))) return null
  // Joined words ("jelly-like") and possessives ("plant's") make awkward blanks.
  if (/['’-]/.test(text)) return null
  if (looksLikeOcrSlip(text)) return null
  if (tags.has('Pronoun') || tags.has('Determiner') || tags.has('Preposition') || tags.has('Conjunction') || tags.has('Copula') || tags.has('Modal') || tags.has('Auxiliary')) return null
  if (names.has(lower)) return 'proper'
  // Whatever comes right after "called" or "known as" is the name of something, even if the tagger thinks it is a verb.
  if (DEFINES_NEXT.test(sentence.slice(0, word.start))) return 'noun'
  if (tags.has('Noun') || tags.has('Acronym') || tags.has('ProperNoun')) return 'noun'
  const next = all[index + 1]
  if (tags.has('Adjective')) {
    // "A quadrilateral has four sides": a rare describing word with no naming word after it is really a naming word.
    if (zipf(text) < 3.8 && !(next && next.tags.has('Noun') && !NEVER.has(next.text.toLowerCase()))) return 'noun'
    return 'adjective'
  }
  // The tagger sometimes calls a rare naming word a verb ("cycle", "stomata"). Rare words after "the/a" or at the start are kept as nouns.
  if (tags.has('Verb') && !/(ing|ed)$/.test(lower) && zipf(text) < 4.2) {
    const previous = all[index - 1]
    if (index === 0 || (previous && (previous.tags.has('Determiner') || previous.tags.has('Adjective') || previous.tags.has('Preposition')))) return 'noun'
  }
  return null
}

const GLUE = /^(a|an|the|of|to|in|on|is|it|at|by|as|and|or|he|him|his|her|she|we|you|they|me|my|i)$/

/**
 * Photos sometimes come back with bits of words ("tion") or two words stuck together ("knowhim", "ofthe").
 * They are not real words, so they must never become a blank.
 */
export function looksLikeOcrSlip(word: string): boolean {
  if (!/^[a-z]+$/.test(word) || zipf(word) >= 3.8) return false
  if (word.length <= 4 && zipf(word) <= RARE_ZIPF) return true
  for (let cut = 1; cut < word.length; cut += 1) {
    const left = word.slice(0, cut)
    const right = word.slice(cut)
    if ((GLUE.test(left) && zipf(right) >= 4) || (GLUE.test(right) && zipf(left) >= 4)) return true
  }
  return false
}

/**
 * Names on this page: capitalised words that are never written in small letters,
 * and that appear capitalised in the middle of a sentence or are tagged as a person or place.
 */
function findNames(tagged: Tagged[][]): Set<string> {
  const lowerSeen = new Set<string>()
  const capitalSeen = new Set<string>()
  for (const words of tagged) {
    words.forEach((word, index) => {
      const lower = word.text.toLowerCase()
      if (/^[a-z]/.test(word.text)) lowerSeen.add(lower)
      else if (/^[A-Z][a-z]/.test(word.text) && (index > 0 || word.tags.has('ProperNoun') || word.tags.has('Person') || word.tags.has('Place') || word.tags.has('Organization'))) capitalSeen.add(lower)
    })
  }
  return new Set([...capitalSeen].filter((word) => !lowerSeen.has(word)))
}

/** TextRank: PageRank over a graph whose nodes are key words and whose links join words that appear near each other. */
function textRank(sequences: string[][], window = 4, iterations = 30, damping = 0.85): Map<string, number> {
  const links = new Map<string, Map<string, number>>()
  const link = (a: string, b: string) => {
    if (a === b) return
    for (const [from, to] of [[a, b], [b, a]]) {
      const out = links.get(from) ?? new Map<string, number>()
      out.set(to, (out.get(to) ?? 0) + 1)
      links.set(from, out)
    }
  }
  for (const sequence of sequences) {
    for (let i = 0; i < sequence.length; i += 1) {
      if (!links.has(sequence[i])) links.set(sequence[i], new Map())
      for (let j = i + 1; j < Math.min(sequence.length, i + window); j += 1) link(sequence[i], sequence[j])
    }
  }
  let rank = new Map<string, number>([...links.keys()].map((key) => [key, 1]))
  const totals = new Map([...links].map(([key, out]) => [key, [...out.values()].reduce((sum, value) => sum + value, 0)]))
  for (let step = 0; step < iterations; step += 1) {
    const next = new Map<string, number>()
    for (const [key, out] of links) {
      let sum = 0
      for (const [other, weight] of out) sum += ((rank.get(other) ?? 0) * weight) / (totals.get(other) || 1)
      next.set(key, 1 - damping + damping * sum)
    }
    rank = next
  }
  const top = Math.max(1, ...rank.values())
  return new Map([...rank].map(([key, value]) => [key, value / top]))
}

function numberScore(word: Tagged, next: Tagged | undefined): number {
  const value = Number(word.text.replace(/,/g, ''))
  if (/^(1[0-9]|20)\d\d$/.test(word.text)) return 5 // a year, like 1930
  if (next && UNITS.test(next.text)) return 4.6 // a measure, like 390 kilometres
  return value >= 10 ? 3.4 : 2.4
}

/**
 * Ranks every word of every sentence. Returns, for each sentence, its words from best to worst.
 * Words that are not good blanks are left out.
 */
export function rankSentences(sentences: string[]): RankedWord[][] {
  const tagged = sentences.map(tagSentence)
  const names = findNames(tagged)
  const parts = tagged.map((words, s) => words.map((word, index) => partOfSpeech(word, index, words, sentences[s], names)))

  const counts = new Map<string, number>()
  tagged.forEach((words) => words.forEach((word) => counts.set(singular(word.text), (counts.get(singular(word.text)) ?? 0) + 1)))

  // TextRank runs over naming words and describing words only, in sentence order.
  const centrality = textRank(tagged.map((words, s) => words.filter((_, i) => parts[s][i] && parts[s][i] !== 'number').map((word) => singular(word.text))))

  return tagged.map((words, s) => {
    const sentence = sentences[s]
    const inSentence = new Map<string, number>()
    for (const word of words) inSentence.set(singular(word.text), (inSentence.get(singular(word.text)) ?? 0) + 1)
    const firstVerb = words.findIndex((word, i) => i > 0 && parts[s][i] === null && (word.tags.has('Verb') || word.tags.has('Copula') || COMMON_VERBS.test(word.text)))
    const opensWithDefinition = firstVerb > 0 && /^(is|are|was|were|means|refers)$/i.test(words[firstVerb].text)
    // The naming word that opens the sentence, before the verb or any "of"/"in", is what the sentence is about.
    // "The potential difference between two points is ..." -> difference. "Photosynthesis is ..." -> Photosynthesis.
    let subject = -1
    for (let i = 0; i < firstVerb; i += 1) {
      if (words[i].tags.has('Preposition') || words[i].text === ',') break
      if (parts[s][i] === 'noun' || parts[s][i] === 'proper') subject = i
    }

    const ranked: RankedWord[] = []
    words.forEach((word, index) => {
      const pos = parts[s][index]
      if (!pos) return
      const key = singular(word.text)
      // A word used twice in one sentence would give its own answer away.
      if ((inSentence.get(key) ?? 0) > 1) return
      const reasons: string[] = []
      let score: number
      if (pos === 'number') {
        score = numberScore(word, words[index + 1])
        reasons.push(score >= 5 ? 'a key date' : score >= 4.5 ? 'a key measurement' : 'a key number')
      } else {
        const rarity = idf(word.text)
        const repeats = counts.get(key) ?? 1
        score = rarity * (1 + 0.45 * Math.log(repeats))
        score += 1.6 * (centrality.get(key) ?? 0)
        if (zipf(word.text) < 3.6) reasons.push('a special subject word')
        if (repeats > 1) reasons.push(`used ${repeats} times on this page`)
        if (DEFINES_NEXT.test(sentence.slice(0, word.start))) {
          score += 3
          reasons.unshift('the sentence gives its name')
        } else if (index === subject) {
          score += (opensWithDefinition ? 2.2 : 1.6) * Math.min(1, rarity / 3)
          reasons.unshift(opensWithDefinition ? 'the sentence explains it' : 'what the sentence is about')
        }
        if (pos === 'proper') {
          score += 0.5
          reasons.push('a name')
        }
        if (pos === 'adjective') score *= 0.45
      }
      const kind: WordKind = pos === 'number' ? 'number' : pos === 'proper' ? 'proper' : 'word'
      ranked.push({ token: { text: word.text, start: word.start, end: word.end }, key, score: Math.round(score * 100) / 100, kind, pos, reasons: reasons.slice(0, 2) })
    })
    return ranked.sort((a, b) => b.score - a.score)
  })
}

/** A sentence whose best word scores below this has nothing worth asking. */
export const MIN_BLANK_SCORE = 2.6
