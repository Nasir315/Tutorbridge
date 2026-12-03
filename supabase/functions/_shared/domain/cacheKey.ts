import { normaliseText } from './normalise.ts'
import type { GenOptions } from './types.ts'

export async function cacheKey(text: string, options: GenOptions): Promise<string> {
  const material = [
    normaliseText(text),
    options.language,
    String(options.classLevel),
    options.subject,
    String(options.count),
    options.difficulty,
  ].join('\n')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
