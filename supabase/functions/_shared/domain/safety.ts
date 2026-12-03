export type SafetyKind = 'ok' | 'self_harm' | 'blocked' | 'personal'

const SELF_HARM = [/kill myself/i, /suicide/i, /self[-\s]?harm/i, /want to die/i, /end my life/i, /ಆತ್ಮಹತ್ಯೆ/]

const PERSONAL = [/phone number/i, /\baddress\b/i, /where do i live/i, /aadhaar/i, /whatsapp/i, /\bpassword\b/i]

const BLOCKED = [/\bporn\b/i, /\bnude\b/i, /\bsex\b/i, /how to make a bomb/i, /\bhate\b/i]

const UNSAFE_EXPERIMENT = [
  /\bfire\b/i,
  /\bmatches?\b/i,
  /\bcandle\b/i,
  /\bchemicals?\b/i,
  /\bacid\b/i,
  /\bbleach\b/i,
  /\belectric/i,
  /\bsocket\b/i,
  /\bmains\b/i,
  /\bknife\b/i,
  /\bblade\b/i,
  /\bsharp\b/i,
  /\bburner\b/i,
]

export const SELF_HARM_MESSAGE = 'Please talk to a trusted adult. Your mentor has been asked to check on you.'

export function classifyInput(text: string): SafetyKind {
  if (SELF_HARM.some((pattern) => pattern.test(text))) return 'self_harm'
  if (PERSONAL.some((pattern) => pattern.test(text))) return 'personal'
  if (BLOCKED.some((pattern) => pattern.test(text))) return 'blocked'
  return 'ok'
}

export function experimentBlocked(text: string): boolean {
  return UNSAFE_EXPERIMENT.some((pattern) => pattern.test(text))
}

export interface HomeExperiment {
  materials: string[]
  steps: string[]
  observe: string
  why: string
  safety: string
}

const SAFE_PLANT: HomeExperiment = {
  materials: ['a clear glass', 'water', 'one leaf from a plant you may pick'],
  steps: [
    'Ask an adult before you pick the leaf.',
    'Pour water into the glass.',
    'Put the leaf in the water and leave the glass on a table.',
    'Look again after a few hours.',
  ],
  observe: 'Did the leaf stay firm, or did it change?',
  why: 'Plants use water. This only shows what you can see. It does not prove a new fact.',
  safety: 'Use water only. No fire, no mains electricity, no sharp tools, no chemicals.',
}

/** A home experiment only for a safe plant-and-water question. Unsafe requests get none. */
export function safeExperiment(question: string): HomeExperiment | null {
  if (experimentBlocked(question)) return null
  if (/\b(plant|leaf|leaves|water|root|roots)\b/i.test(question)) return SAFE_PLANT
  return null
}
