/** OCR word accuracy: how many words of the true text were read correctly, in order (longest common subsequence). */
export function words(text: string): string[] {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []
}

export function wordAccuracy(truth: string, read: string): { recall: number; precision: number; truthWords: number; readWords: number } {
  const a = words(truth)
  const b = words(read)
  let previous = new Uint16Array(b.length + 1)
  for (let i = 1; i <= a.length; i += 1) {
    const current = new Uint16Array(b.length + 1)
    for (let j = 1; j <= b.length; j += 1) current[j] = a[i - 1] === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], current[j - 1])
    previous = current
  }
  const common = previous[b.length]
  return { recall: a.length ? common / a.length : 0, precision: b.length ? common / b.length : 0, truthWords: a.length, readWords: b.length }
}
