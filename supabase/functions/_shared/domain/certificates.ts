export const MIN_CERTIFICATE_HOURS = 10
export const MAX_COUNTED_HOURS_PER_DAY = 3

export interface HourSession {
  mentorId: string
  studentId: string
  startedAt: string
  minutes: number
  confirmed: boolean
}

export interface HourTotals {
  hours: number
  sessionCount: number
  studentCount: number
}

/** Confirmed sessions only. Each day counts at most 3 hours. */
export function countedHours(sessions: HourSession[], mentorId: string): HourTotals {
  const confirmed = sessions.filter((session) => session.mentorId === mentorId && session.confirmed && session.minutes > 0)
  const byDay = new Map<string, number>()
  for (const session of confirmed) {
    const day = session.startedAt.slice(0, 10)
    byDay.set(day, (byDay.get(day) ?? 0) + session.minutes)
  }
  let minutes = 0
  for (const value of byDay.values()) minutes += Math.min(value, MAX_COUNTED_HOURS_PER_DAY * 60)
  return {
    hours: Math.round((minutes / 60) * 10) / 10,
    sessionCount: confirmed.length,
    studentCount: new Set(confirmed.map((session) => session.studentId)).size,
  }
}

export function canIssueCertificate(totals: HourTotals, minimum = MIN_CERTIFICATE_HOURS): boolean {
  return totals.hours >= minimum && totals.sessionCount > 0
}
