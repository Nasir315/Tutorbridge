import { describe, expect, it } from 'vitest'
import { SAMPLE_PAGES } from '../src/data/samples'
import { checkAnswer } from '../src/quiz/check'
import { pickChoices } from '../src/quiz/choices'
import { makeQuiz } from '../src/quiz/makeQuiz'
import { cleanText, splitSentences } from '../src/quiz/text'

const plants = SAMPLE_PAGES[0].text

describe('blank generator', () => {
  it('makes about five real fill-in-the-blank questions from a page', () => {
    const quiz = makeQuiz(plants)
    console.log(quiz.questions.map((q) => `${q.before}[${q.answer}]${q.after} | ${q.choices.join(', ')}`).join('\n'))
    expect(quiz.title).toBe('How Plants Make Food')
    expect(quiz.questions).toHaveLength(5)
    const answers = quiz.questions.map((q) => q.answer.toLowerCase())
    expect(answers).toContain('photosynthesis')
    expect(answers).toContain('stomata')
    expect(new Set(answers).size).toBe(answers.length)
    for (const q of quiz.questions) {
      expect(q.before + q.answer + q.after).toBe(q.sentence)
      expect(q.answer.length).toBeGreaterThanOrEqual(4)
    }
  })

  it('never blanks small common words', () => {
    for (const page of SAMPLE_PAGES) {
      for (const q of makeQuiz(page.text).questions) {
        expect(['the', 'this', 'called', 'which', 'their', 'into', 'from']).not.toContain(q.answer.toLowerCase())
      }
    }
  })

  it('keeps questions in passage order and blanks one word per sentence', () => {
    const quiz = makeQuiz(SAMPLE_PAGES[1].text)
    const positions = quiz.questions.map((q) => quiz.passage.replace(/\n/g, ' ').indexOf(q.sentence))
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
    expect(new Set(quiz.questions.map((q) => q.sentence)).size).toBe(quiz.questions.length)
  })

  it('handles messy OCR text with broken lines and hyphens', () => {
    const messy = 'THE HEART\nThe heart is a mus-\ncular organ | that pumps blood.\nBlood carries oxygen to every part of the body through arteries.\n\nVeins bring the blood back to the heart.'
    const text = cleanText(messy)
    expect(text).toContain('muscular organ')
    expect(splitSentences(text)[0]).toBe('THE HEART.')
    const quiz = makeQuiz(messy)
    expect(quiz.questions.length).toBeGreaterThanOrEqual(2)
  })

  it('skips heading lines like a chapter label', () => {
    const quiz = makeQuiz('Chapter 6 Science Class 7\nThe Human Heart\nThe heart is a muscular organ about the size of your fist. The heart has four chambers inside it. Veins bring blood back to the heart from the body.')
    expect(quiz.title).toBe('The Human Heart')
    expect(quiz.questions.every((q) => !q.sentence.includes('Chapter'))).toBe(true)
  })

  it('does not split on decimals or abbreviations', () => {
    expect(splitSentences('Dr. Rao measured 3.5 litres of water. It was cold.')).toEqual([
      'Dr. Rao measured 3.5 litres of water.',
      'It was cold.',
    ])
  })

  it('returns no questions for text that is too short', () => {
    expect(makeQuiz('Hello there.').questions).toHaveLength(0)
  })
})

describe('answer checker', () => {
  it('ignores case and spaces', () => {
    expect(checkAnswer('  Photosynthesis ', 'photosynthesis')).toBe('correct')
  })
  it('accepts plurals', () => {
    expect(checkAnswer('leaf', 'leaf')).toBe('correct')
    expect(checkAnswer('root', 'roots')).toBe('correct')
    expect(checkAnswer('cloud', 'clouds')).toBe('correct')
    expect(checkAnswer('berries', 'berry')).toBe('correct')
  })
  it('allows one small typo in longer words', () => {
    expect(checkAnswer('chlorophyl', 'chlorophyll')).toBe('close')
    expect(checkAnswer('stomota', 'stomata')).toBe('close')
  })
  it('is strict for short words and numbers', () => {
    expect(checkAnswer('sum', 'sun')).toBe('wrong')
    expect(checkAnswer('1931', '1930')).toBe('wrong')
    expect(checkAnswer('1930', '1930')).toBe('correct')
  })
  it('rejects wrong or empty answers', () => {
    expect(checkAnswer('', 'oxygen')).toBe('wrong')
    expect(checkAnswer('water', 'oxygen')).toBe('wrong')
    expect(checkAnswer('chlorine', 'chlorophyll')).toBe('wrong')
  })
})

describe('choice picker', () => {
  it('uses key words from the same passage only, never random words', () => {
    for (const page of SAMPLE_PAGES) {
      const quiz = makeQuiz(page.text)
      const passageWords = new Set((quiz.passage.toLowerCase().match(/[a-z]+|\d+/g) ?? []))
      for (const q of quiz.questions) {
        expect(q.choices.map((c) => c.toLowerCase())).toContain(q.answer.toLowerCase())
        expect(q.choices.length).toBeLessThanOrEqual(4)
        expect(new Set(q.choices.map((c) => c.toLowerCase())).size).toBe(q.choices.length)
        for (const choice of q.choices) {
          if (!/^\d+$/.test(choice)) expect(passageWords.has(choice.toLowerCase())).toBe(true)
        }
      }
    }
  })

  it('gives four choices for a normal page', () => {
    const quiz = makeQuiz(plants)
    expect(quiz.questions.every((q) => q.choices.length === 4)).toBe(true)
  })

  it('offers numbers for a number answer', () => {
    const choices = pickChoices({ word: '1930', key: '1930', score: 4, kind: 'number' }, [
      { word: '390', key: '390', score: 3.5, kind: 'number' },
      { word: 'Gandhi', key: 'gandhi', score: 5, kind: 'proper' },
    ], 'In 1930, Gandhi started a protest.')
    expect(choices).toHaveLength(4)
    expect(choices.every((c) => /^\d+$/.test(c))).toBe(true)
    expect(choices).toContain('1930')
  })

  it('does not offer words that are in the question sentence or look like the answer', () => {
    const choices = pickChoices(
      { word: 'leaves', key: 'leave', score: 5, kind: 'word' },
      [
        { word: 'leaf', key: 'leaf', score: 4, kind: 'word' },
        { word: 'roots', key: 'root', score: 4, kind: 'word' },
        { word: 'sunlight', key: 'sunlight', score: 4, kind: 'word' },
        { word: 'starch', key: 'starch', score: 4, kind: 'word' },
        { word: 'glucose', key: 'glucose', score: 4, kind: 'word' },
      ],
      'It takes place mainly in the leaves, not in the starch.',
    )
    expect(choices).not.toContain('leaf')
    expect(choices).not.toContain('starch')
    expect(choices).toContain('leaves')
  })
})
