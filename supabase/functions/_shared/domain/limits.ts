export const DAILY_LIMIT_DEFAULT = 10
export const WEAK_WINDOW = 10
export const WEAK_THRESHOLD = 0.6
export const MIN_EXTRACT_CHARS = 200
export const LOW_CONFIDENCE = 0.5
export const PIN_MAX_FAILURES = 5
export const PIN_LOCK_MINUTES = 15

export function startOfUtcDay(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
}

export function countToday(timestamps: string[], now: Date): number {
  const start = startOfUtcDay(now)
  return timestamps.filter((stamp) => {
    const time = new Date(stamp).getTime()
    return Number.isFinite(time) && time >= start
  }).length
}

export function overDailyLimit(used: number, limit = DAILY_LIMIT_DEFAULT): boolean {
  return used >= limit
}

export function shouldRetake(text: string, confidence: number | null): boolean {
  const length = text.replace(/\s+/g, ' ').trim().length
  if (length < MIN_EXTRACT_CHARS) return true
  if (confidence !== null && confidence < LOW_CONFIDENCE) return true
  return false
}
