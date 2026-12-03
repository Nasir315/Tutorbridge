import type { GenOptions, QuizDraft } from '../domain/types.ts'

export interface Extracted {
  text: string
  confidence: number | null
}

export interface AiProvider {
  id: string
  extractText(image: Uint8Array): Promise<Extracted>
  generateQuiz(text: string, options: GenOptions): Promise<QuizDraft>
}
