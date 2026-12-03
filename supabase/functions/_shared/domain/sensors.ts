export interface SensorReadingInput {
  temperature_c: number
  humidity_pct: number
  light_pct: number
  soil_pct: number
}

export function validateReading(input: SensorReadingInput): string | null {
  if (!inRange(input.temperature_c, -20, 80)) return 'temperature is out of range'
  if (!inRange(input.humidity_pct, 0, 100)) return 'humidity is out of range'
  if (!inRange(input.light_pct, 0, 100)) return 'light is out of range'
  if (!inRange(input.soil_pct, 0, 100)) return 'soil is out of range'
  return null
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max
}

/** Reject a second reading sooner than 20 seconds. */
export function readingTooSoon(previousTakenAt: string | null, now: Date, gapMs = 20_000): boolean {
  if (!previousTakenAt) return false
  const previous = new Date(previousTakenAt).getTime()
  if (!Number.isFinite(previous)) return false
  return now.getTime() - previous < gapMs
}

export function soilLabel(soilPct: number): 'Dry' | 'OK' | 'Wet' {
  if (soilPct < 30) return 'Dry'
  if (soilPct <= 70) return 'OK'
  return 'Wet'
}

export async function hashDeviceKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export interface KitPoint {
  takenAt: string
  temperatureC: number
  humidityPct: number
  lightPct: number
  soilPct: number
}

export function readingQuiz(readings: KitPoint[]): { prompt: string; options: string[]; answer: string }[] {
  if (readings.length === 0) return []
  const ordered = [...readings].sort((a, b) => a.takenAt.localeCompare(b.takenAt))
  const soil = ordered.reduce((sum, item) => sum + item.soilPct, 0) / ordered.length
  const label = soilLabel(soil)
  const highest = Math.round(Math.max(...ordered.map((item) => item.temperatureC)))
  const first = ordered[0]!.lightPct
  const last = ordered[ordered.length - 1]!.lightPct
  const trend = last > first + 5 ? 'up' : last < first - 5 ? 'down' : 'about the same'
  const tempOptions = [String(highest), String(highest - 3), String(highest + 4), String(highest + 8)]
  return [
    { prompt: 'Was the soil mostly dry, ok, or wet?', options: ['Dry', 'OK', 'Wet'], answer: label },
    { prompt: 'What was the highest temperature, rounded to a whole number?', options: tempOptions, answer: String(highest) },
    { prompt: 'From the first reading to the last, did the light go up, down, or stay about the same?', options: ['up', 'down', 'about the same'], answer: trend },
  ]
}
