import type { GenOptions, QuizDraft } from '../domain/types.ts'
import type { AiProvider, Extracted } from './types.ts'

const MESSAGE = 'The real provider stub does not call any network. Leave AI_PROVIDER=mock until a provider file is added.'

/** Switched off by default. Selecting AI_PROVIDER=real uses this stub and makes no external call. */
export const realProvider: AiProvider = {
  id: 'real',
  extractText(_image: Uint8Array): Promise<Extracted> {
    return Promise.reject(new Error(MESSAGE))
  },
  generateQuiz(_text: string, _options: GenOptions): Promise<QuizDraft> {
    return Promise.reject(new Error(MESSAGE))
  },
}
