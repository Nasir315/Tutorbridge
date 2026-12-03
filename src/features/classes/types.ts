/** Classes connect mentors and students. The demo keeps them in this browser; real accounts use Supabase. */
export const SUBJECTS = ['English', 'Maths', 'Science', 'Social Science'] as const
export type Subject = (typeof SUBJECTS)[number]
export type MemberStatus = 'pending' | 'invited' | 'approved'

export interface Person {
  id: string
  name: string
  classLevel: number
}

/** A Class as its mentor sees it. */
export interface MentorClass {
  id: string
  subject: Subject
  classLevel: number
  weeklySlot: string
  maxStudents: number
  code: string
  members: Person[]
  pending: Person[]
  invitedCount: number
  liveRoomId: string | null
}

/** A Class as a student sees it. */
export interface StudentClass {
  id: string
  subject: Subject
  classLevel: number
  weeklySlot: string
  mentorFirstName: string
  college: string
  verified: boolean
  seatsLeft: number
  /** Shown instead of "Verified" when set, for example "Demo mentor" in demo accounts. */
  badge?: string
  myStatus: MemberStatus | null
  liveRoomId: string | null
}

/** A "Need help with" post as mentors see it: subject and class only. No name. */
export interface HelpRequest {
  id: string
  subject: Subject
  classLevel: number
  createdAt: string
  invited: boolean
}

export interface MyHelpRequest {
  id: string
  subject: Subject
  status: 'open' | 'matched' | 'closed'
}

export interface NewClass {
  subject: Subject
  classLevel: number
  weeklySlot: string
  maxStudents: number
}

export interface MentorClassesData {
  mentorName: string
  college: string
  verified: boolean
  /** Shown instead of the verified chip when set, for example "Demo mentor" in demo accounts. */
  badge?: string
  classes: MentorClass[]
  requests: HelpRequest[]
  createClass: (input: NewClass) => Promise<void>
  answerJoin: (classId: string, studentId: string, approve: boolean) => Promise<void>
  invite: (classId: string, requestId: string) => Promise<void>
  startLive: (classId: string) => Promise<string>
}

export interface StudentClassesData {
  studentName: string
  classLevel: number
  myClasses: StudentClass[]
  openClasses: StudentClass[]
  myRequests: MyHelpRequest[]
  askToJoin: (classId: string) => Promise<void>
  joinWithCode: (code: string) => Promise<void>
  answerInvite: (classId: string, accept: boolean) => Promise<void>
  postRequest: (subject: Subject) => Promise<void>
  closeRequest: (id: string) => Promise<void>
}

export const CODE_RULE = /^[A-Z2-9]{6}$/

export function classTitle(item: { subject: string; classLevel: number }): string {
  return `${item.subject} · Class ${item.classLevel}`
}

export function timeAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return minutes <= 1 ? 'just now' : `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? '1 day ago' : `${days} days ago`
}
