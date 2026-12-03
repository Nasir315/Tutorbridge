import { describe, expect, it } from 'vitest'
import { SAMPLE_PAGES } from '../src/data/samples'
import { idf, zipf } from '../src/quiz/frequency'
import { makeQuiz } from '../src/quiz/makeQuiz'
import { rankSentences } from '../src/quiz/rank'
import { NEVER_BLANK, PARAGRAPHS } from './fixtures/paragraphs'

const answersOf = (text: string) => makeQuiz(text).questions.map((q) => q.answer.toLowerCase())

describe('word-ranking model', () => {
  it('blanks "Photosynthesis" in the photosynthesis sentence', () => {
    const quiz = makeQuiz("Photosynthesis is an important process in a plant's life cycle.")
    expect(quiz.questions).toHaveLength(1)
    expect(quiz.questions[0].answer).toBe('Photosynthesis')
    expect(quiz.questions[0].after).toBe(" is an important process in a plant's life cycle.")
    expect(quiz.questions[0].why).toBeTruthy()
  })

  it('ranks every word and puts the key word first', () => {
    const [ranked] = rankSentences(["Photosynthesis is an important process in a plant's life cycle."])
    expect(ranked[0].token.text).toBe('Photosynthesis')
    const ranks = ranked.map((word) => word.token.text.toLowerCase())
    for (const word of ['is', 'an', 'important', 'in', 'a']) expect(ranks).not.toContain(word)
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score)
  })

  it('never blanks small words like "on", "as", "the" or "is"', () => {
    const pages = [...PARAGRAPHS.map((p) => p.text), ...SAMPLE_PAGES.map((p) => p.text),
      'The book is on the table as usual. It was on time as the bus came on the road.',
      'As the sun sets on the hills, the sky turns red. The birds fly back to their nests as it gets dark.']
    for (const text of pages) {
      for (const answer of answersOf(text)) expect(NEVER_BLANK).not.toContain(answer)
      for (const list of rankSentences(text.split(/(?<=\.)\s+/))) {
        for (const word of list) {
          expect(NEVER_BLANK).not.toContain(word.token.text.toLowerCase())
          if (word.kind !== 'number') expect(word.token.text.length).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })

  for (const paragraph of PARAGRAPHS.filter((p) => p.mustHit > 1)) {
    it(`picks sensible blanks: ${paragraph.subject}, Class ${paragraph.classLevel} (${paragraph.id})`, () => {
      const answers = answersOf(paragraph.text)
      expect(answers.length).toBeGreaterThanOrEqual(4)
      expect(new Set(answers).size).toBe(answers.length)
      const hits = answers.filter((answer) => paragraph.expected.includes(answer))
      expect(hits.length, `got ${answers.join(', ')}`).toBeGreaterThanOrEqual(paragraph.mustHit)
    })
  }

  it('skips sentences with nothing worth asking', () => {
    expect(makeQuiz('It was very good. They did it again and again. We all went there too.').questions).toHaveLength(0)
  })

  it('blanks a named term after "called" or "known as"', () => {
    expect(answersOf('This breaking down of rocks is called weathering.')).toEqual(['weathering'])
    expect(answersOf('Chanakya, also known as Kautilya, was a minister.')).toEqual(['kautilya'])
  })

  it('offers same-type words from the page as choices', () => {
    const quiz = makeQuiz(PARAGRAPHS.find((p) => p.id === 'mauryas')!.text)
    const ashoka = quiz.questions.find((q) => q.answer === 'Ashoka')!
    // A name gets other names as choices, with their capital letters.
    expect(ashoka.choices.filter((c) => /^[A-Z]/.test(c)).length).toBeGreaterThanOrEqual(3)
  })

  it('uses the background word list for rarity', () => {
    expect(zipf('the')).toBeGreaterThan(7)
    expect(idf('the')).toBeLessThan(0.5)
    expect(idf('photosynthesis')).toBeGreaterThan(idf('process'))
    expect(idf('stomata')).toBeGreaterThan(idf('water'))
  })
})

describe('OCR slips', () => {
  it('never blanks bits of words or words stuck together', async () => {
    const { looksLikeOcrSlip } = await import('../src/quiz/rank')
    for (const slip of ['tion', 'knowhim', 'ofthe', 'tothe', 'wea']) expect(looksLikeOcrSlip(slip)).toBe(true)
    for (const word of ['topsoil', 'rainwater', 'stomata', 'chlorophyll', 'photosynthesis', 'humus', 'dhamma']) expect(looksLikeOcrSlip(word)).toBe(false)
    const answers = makeQuiz("Sergeant Pike didnt look up. \"I knowhim,\" he said casually. The boy opened his mouth and howled loudly in the station.").questions.map((q) => q.answer)
    expect(answers).not.toContain('didnt')
    expect(answers).not.toContain('knowhim')
  })
})
