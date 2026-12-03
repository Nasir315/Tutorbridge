import { assembleQuiz } from '../domain/mockQuiz.ts'
import { PLANT_PAGE } from '../domain/passages.ts'
import type { QuizDraft } from '../domain/types.ts'
import { realProvider } from './real.ts'
import type { AiProvider, Extracted } from './types.ts'

export type { AiProvider, Extracted }

const mockProvider: AiProvider = {
  id: 'mock',
  extractText(_image: Uint8Array): Promise<Extracted> {
    return Promise.resolve({ text: PLANT_PAGE, confidence: 0.95 })
  },
  generateQuiz(text: string, options): Promise<QuizDraft> {
    return Promise.resolve(assembleQuiz(text, options).draft)
  },
}

/**
 * AI_PROVIDER selects the adapter. mock is the default and makes no network call.
 * AI_PROVIDER=real selects the stub in real.ts, which also makes no network call.
 * A future provider is a new file plus one branch in this function.
 */
export function getProvider(): AiProvider {
  const name = Deno.env.get('AI_PROVIDER') ?? 'mock'
  if (name === 'mock' || name === '') return mockProvider
  if (name === 'real') return realProvider
  throw new Error(
    `AI_PROVIDER "${name}" is not implemented. Use "mock", or add a file under supabase/functions/_shared/ai and register it in registry.ts.`,
  )
}
