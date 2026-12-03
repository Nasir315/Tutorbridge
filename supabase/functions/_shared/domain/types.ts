export type Role = 'student' | 'mentor' | 'guardian' | 'admin'
export type Language = 'en' | 'kn'
export type QuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'short'
export type Difficulty = 'easy' | 'medium' | 'hard'
export type AccountStatus = 'pending_consent' | 'active' | 'deletion_requested'
export type ReviewStatus = 'pending' | 'approved'
export type AssessmentKind = 'pre' | 'post' | 'worksheet' | 'generated'

export const CONSENT_PURPOSES = [
  "Create my child's learning account",
  "Use text from my child's textbook page to make quizzes",
  'Let the assigned mentor see progress',
] as const

export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number]

export const SUBJECTS = ['Maths', 'Science', 'English', 'Social Science'] as const

export interface QuizQuestion {
  type: QuestionType
  prompt: string
  options: string[]
  answer: string
  explanation: string
  source_quote: string
  topic: string
  difficulty: Difficulty
}

export interface QuizDraft {
  questions: QuizQuestion[]
}

export interface GenOptions {
  classLevel: number
  subject: string
  language: Language
  count: 5 | 10
  difficulty: Difficulty
}

export interface Failure {
  index: number
  reason: string
}
