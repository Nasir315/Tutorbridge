/** Collapse whitespace. Case stays as written. */
export function normaliseText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export function wordCount(value: string): number {
  const trimmed = value.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

export function sentencesOf(value: string): string[] {
  return value
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}
