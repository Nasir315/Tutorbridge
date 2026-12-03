import { normaliseText, sentencesOf, wordCount } from './normalise.ts'
import type { Failure, QuizDraft, QuizQuestion, QuestionType } from './types.ts'

const TYPES: QuestionType[] = ['mcq', 'true_false', 'fill_blank', 'short']

function maxWords(classLevel: number): number {
  return classLevel <= 7 ? 12 : 16
}

function explanationOk(explanation: string, classLevel: number): string | null {
  const parts = sentencesOf(explanation)
  if (parts.length < 1 || parts.length > 2) return 'explanation must be 1 or 2 sentences'
  const limit = maxWords(classLevel)
  for (const part of parts) {
    if (wordCount(part) > limit) return 'explanation sentence is too long for this class'
    for (const word of part.split(/\s+/)) {
      const bare = word.replace(/[^A-Za-z]/g, '')
      if (bare.length > 16) return 'explanation has a word that is too long'
    }
  }
  return null
}

export function validateQuestion(question: QuizQuestion, sourceText: string, classLevel: number): string | null {
  if (!TYPES.includes(question.type)) return 'unknown question type'
  if (!question.prompt.trim()) return 'prompt is empty'
  if (!['easy', 'medium', 'hard'].includes(question.difficulty)) return 'difficulty is missing'
  if (!question.topic.trim() || question.topic.trim().length > 40) return 'topic name is missing or too long'
  const explanationProblem = explanationOk(question.explanation, classLevel)
  if (explanationProblem) return explanationProblem
  const quote = normaliseText(question.source_quote)
  const source = normaliseText(sourceText)
  if (!quote || !source.includes(quote)) return 'source_quote is not in the page text'
  const options = question.options.map((option) => option.trim())
  if (new Set(options).size !== options.length) return 'options repeat'
  if (question.type === 'mcq') {
    if (options.length !== 4) return 'mcq needs 4 options'
    if (!options.includes(question.answer.trim())) return 'answer is not one of the options'
    if (!quote.includes(normaliseText(question.answer))) return 'answer is not in the source quote'
  } else if (question.type === 'true_false') {
    if (options.length !== 2 || options[0] !== 'True' || options[1] !== 'False') return 'true or false options must be True and False'
    if (question.answer !== 'True' && question.answer !== 'False') return 'answer must be True or False'
    const prompt = normaliseText(question.prompt)
    if (question.answer === 'True' && prompt !== quote && !prompt.includes(quote)) {
      return 'a true statement must match the quote'
    }
    if (question.answer === 'False' && prompt === quote) return 'a false statement must differ from the quote'
  } else {
    if (options.length !== 0) return 'this question type has no options'
    const answer = normaliseText(question.answer)
    if (!answer) return 'answer is empty'
    if (!quote.includes(answer)) return 'answer is not in the source quote'
  }
  return null
}

export function validateQuiz(draft: QuizDraft, sourceText: string, classLevel: number): { ok: boolean; failures: Failure[] } {
  const failures: Failure[] = []
  if (!draft || !Array.isArray(draft.questions)) {
    return { ok: false, failures: [{ index: -1, reason: 'questions array is missing' }] }
  }
  const seen = new Set<string>()
  draft.questions.forEach((question, index) => {
    const reason = validateQuestion(question, sourceText, classLevel)
    if (reason) failures.push({ index, reason })
    const key = normaliseText(question.prompt).toLowerCase()
    if (seen.has(key)) failures.push({ index, reason: 'duplicate question' })
    seen.add(key)
  })
  return { ok: failures.length === 0, failures }
}
