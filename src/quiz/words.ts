/** Word helpers shared by the quiz maker, the answer checker and the choice picker. */

export const STOPWORDS = new Set(
  `a about above across after again against all almost along already also although always am among an and another any anyone
  anything are around as at away back be became because become becomes been before being below between both but by called
  came can cannot could did different do does doing done down during each either else enough even ever every example
  examples few find first for found from further get gets give given gives go goes going gone got great had has have having
  he help helps her here hers him his how however if in inside instead into is it its itself just keep keeps kind kinds know
  known large last later least less let like little lot lots made main mainly make makes making many may maybe mean means
  might more most much must my near need needs never new next no none nor not nothing now of off often on once one only onto
  or other others our out outside over own part parts per place put rather really said same say says see seen several shall
  she should show shown shows similar since small so some something sometimes soon still such take taken takes than that the
  their them themselves then there therefore these they thing things this those though through thus to together too took
  toward towards two under unless until up upon us use used uses using usually very was way ways we well went were what
  when where whether which while who whole whom whose why will with within without would yes yet you your also called named
  three four five six seven eight nine ten into onto lets it's that's there's they're we're don't doesn't isn't aren't
  wasn't weren't can't won't each every important certain called able tiny huge big another`.split(/\s+/).filter(Boolean),
)

export function isNumberWord(word: string): boolean {
  return /^\d+(?:[.,]\d+)*$/.test(word)
}

/** Lower-case and turn simple plurals into the singular form. */
export function singular(word: string): string {
  const w = word.toLowerCase()
  if (isNumberWord(w)) return w.replace(/,/g, '')
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (w.length > 4 && /(ss|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1)
  return w
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
    }
    previous = current
  }
  return previous[b.length]
}

/** Small, stable hash so the same quiz always shows choices in the same order. */
export function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items]
  let state = seed || 1
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const swap = state % (index + 1)
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}
