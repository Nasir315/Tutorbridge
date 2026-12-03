import { useCallback, useEffect, useState } from 'react'
import type { HelpRequest, MemberStatus, MentorClass, MentorClassesData, MyHelpRequest, Person, StudentClass, StudentClassesData, Subject } from '../features/classes/types'
import { DEMO_STUDENT_ID } from './demoStore'

/**
 * Demo Classes, shared by the demo mentor (Aien) and the demo student (Nasir) through localStorage.
 * Open the mentor and the student in two tabs and they see the same Classes, requests and live class.
 */
const KEY = 'tutorbridge-demo-classes-v2'
export const DEMO_MENTOR_ID = 'demo-aien'
const NASIR: Person = { id: DEMO_STUDENT_ID, name: 'Nasir', classLevel: 7 }

interface DemoMember extends Person { status: MemberStatus; requestId?: string }
interface DemoClass {
  id: string
  mentorId: string
  mentorName: string
  college: string
  verified: boolean
  subject: Subject
  classLevel: number
  weeklySlot: string
  maxStudents: number
  code: string
  members: DemoMember[]
}
interface DemoRequest { id: string; studentId: string; subject: Subject; classLevel: number; createdAt: string; status: 'open' | 'matched' | 'closed' }
export interface DemoRoom { id: string; classId: string; startedAt: string; endedAt?: string }
interface DemoClassesState { classes: DemoClass[]; requests: DemoRequest[]; rooms: DemoRoom[] }

const ago = (hours: number) => new Date(Date.now() - hours * 3600000).toISOString()

function seed(): DemoClassesState {
  const aien = { mentorId: DEMO_MENTOR_ID, mentorName: 'Aien', college: 'RV College of Engineering', verified: true }
  return {
    classes: [
      {
        id: 'class-sci7', ...aien, subject: 'Science', classLevel: 7, weeklySlot: 'Saturdays, 10:00 AM', maxStudents: 8, code: 'K7M3QX',
        members: [
          { ...NASIR, status: 'approved' },
          { id: 'demo-imran', name: 'Imran', classLevel: 7, status: 'approved' },
          { id: 'demo-kavya', name: 'Kavya', classLevel: 7, status: 'pending' },
        ],
      },
      {
        id: 'class-eng8', ...aien, subject: 'English', classLevel: 8, weeklySlot: 'Sundays, 4:00 PM', maxStudents: 6, code: 'R4TB8N',
        members: [{ id: 'demo-asha', name: 'Asha', classLevel: 8, status: 'approved' }],
      },
      {
        id: 'class-math7', mentorId: 'demo-arjun', mentorName: 'Arjun', college: 'BMS College of Engineering', verified: true,
        subject: 'Maths', classLevel: 7, weeklySlot: 'Wednesdays, 5:00 PM', maxStudents: 6, code: 'M9PXW2',
        members: [{ id: 'demo-x1', name: 'Sana', classLevel: 7, status: 'approved' }, { id: 'demo-x2', name: 'Raju', classLevel: 7, status: 'approved' }],
      },
      {
        id: 'class-eng7', mentorId: 'demo-divya', mentorName: 'Divya', college: 'PES University', verified: true,
        subject: 'English', classLevel: 7, weeklySlot: 'Fridays, 6:00 PM', maxStudents: 5, code: 'E7HJ3K', members: [],
      },
      {
        id: 'class-soc7', mentorId: 'demo-sameer', mentorName: 'Sameer', college: 'NIE Mysuru', verified: true,
        subject: 'Social Science', classLevel: 7, weeklySlot: 'Tuesdays, 5:30 PM', maxStudents: 8, code: 'S7QW4T',
        members: [{ ...NASIR, status: 'invited', requestId: 'req-nasir-soc' }],
      },
    ],
    requests: [
      { id: 'req-nasir-soc', studentId: DEMO_STUDENT_ID, subject: 'Social Science', classLevel: 7, createdAt: ago(30), status: 'open' },
      { id: 'req-a', studentId: 'demo-y1', subject: 'Science', classLevel: 7, createdAt: ago(5), status: 'open' },
      { id: 'req-b', studentId: 'demo-y2', subject: 'English', classLevel: 8, createdAt: ago(26), status: 'open' },
      { id: 'req-c', studentId: 'demo-y3', subject: 'Maths', classLevel: 6, createdAt: ago(50), status: 'open' },
    ],
    rooms: [],
  }
}

function load(): DemoClassesState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as DemoClassesState
  } catch {
    // Use fresh sample data.
  }
  return seed()
}

function save(state: DemoClassesState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Private mode: the demo still works in this tab.
  }
  window.dispatchEvent(new Event('tutorbridge-demo-classes'))
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function newCode(): string {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join('')
}

const liveRoom = (state: DemoClassesState, classId: string) => state.rooms.find((room) => room.classId === classId && !room.endedAt)?.id ?? null
const approved = (item: DemoClass) => item.members.filter((member) => member.status === 'approved')

/** Keeps every tab of the demo in step: changes in one tab show up in the others. */
function useDemoClassesState(): [DemoClassesState, (change: (state: DemoClassesState) => DemoClassesState) => void] {
  const [state, setState] = useState<DemoClassesState>(load)
  useEffect(() => {
    const refresh = () => setState(load())
    window.addEventListener('storage', refresh)
    window.addEventListener('tutorbridge-demo-classes', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('tutorbridge-demo-classes', refresh)
    }
  }, [])
  const update = useCallback((change: (state: DemoClassesState) => DemoClassesState) => {
    const next = change(load())
    save(next)
    setState(next)
  }, [])
  return [state, update]
}

export function useDemoMentorClasses(): MentorClassesData & { reset: () => void } {
  const [state, update] = useDemoClassesState()
  const classes: MentorClass[] = state.classes.filter((item) => item.mentorId === DEMO_MENTOR_ID).map((item) => ({
    id: item.id,
    subject: item.subject,
    classLevel: item.classLevel,
    weeklySlot: item.weeklySlot,
    maxStudents: item.maxStudents,
    code: item.code,
    members: approved(item),
    pending: item.members.filter((member) => member.status === 'pending'),
    invitedCount: item.members.filter((member) => member.status === 'invited').length,
    liveRoomId: liveRoom(state, item.id),
  }))
  const mine = new Set(classes.map((item) => item.id))
  const requests: HelpRequest[] = state.requests.filter((request) => request.status === 'open').map((request) => ({
    id: request.id,
    subject: request.subject,
    classLevel: request.classLevel,
    createdAt: request.createdAt,
    invited: state.classes.some((item) => mine.has(item.id) && item.members.some((member) => member.requestId === request.id)),
  }))
  return {
    mentorName: 'Aien',
    college: 'RV College of Engineering',
    verified: true,
    classes,
    requests,
    async createClass(input) {
      update((current) => ({
        ...current,
        classes: [...current.classes, {
          id: newId('class'), mentorId: DEMO_MENTOR_ID, mentorName: 'Aien', college: 'RV College of Engineering', verified: true,
          ...input, code: newCode(), members: [],
        }],
      }))
    },
    async answerJoin(classId, studentId, approve) {
      update((current) => ({
        ...current,
        classes: current.classes.map((item) => item.id !== classId ? item : {
          ...item,
          members: approve
            ? item.members.map((member) => (member.id === studentId && member.status === 'pending' ? { ...member, status: 'approved' } : member))
            : item.members.filter((member) => !(member.id === studentId && member.status === 'pending')),
        }),
      }))
    },
    async invite(classId, requestId) {
      update((current) => {
        const request = current.requests.find((item) => item.id === requestId && item.status === 'open')
        const target = current.classes.find((item) => item.id === classId)
        if (!request || !target) throw new Error('This request is closed.')
        if (request.subject !== target.subject || request.classLevel !== target.classLevel) throw new Error('Invite students to a class with the same subject and class.')
        if (target.members.some((member) => member.id === request.studentId)) return current
        const person = request.studentId === DEMO_STUDENT_ID ? NASIR : { id: request.studentId, name: 'Student', classLevel: request.classLevel }
        return {
          ...current,
          classes: current.classes.map((item) => item.id !== classId ? item : { ...item, members: [...item.members, { ...person, status: 'invited', requestId }] }),
        }
      })
    },
    async startLive(classId) {
      const existing = liveRoom(load(), classId)
      if (existing) return existing
      const id = newId('room')
      update((current) => ({ ...current, rooms: [...current.rooms, { id, classId, startedAt: new Date().toISOString() }] }))
      return id
    },
    reset() {
      update(() => seed())
    },
  }
}

function toStudentClass(state: DemoClassesState, item: DemoClass): StudentClass {
  const me = item.members.find((member) => member.id === DEMO_STUDENT_ID)
  return {
    id: item.id,
    subject: item.subject,
    classLevel: item.classLevel,
    weeklySlot: item.weeklySlot,
    mentorFirstName: item.mentorName,
    college: item.college,
    verified: item.verified,
    seatsLeft: item.maxStudents - approved(item).length,
    myStatus: me?.status ?? null,
    liveRoomId: me?.status === 'approved' ? liveRoom(state, item.id) : null,
  }
}

export function useDemoStudentClasses(): StudentClassesData {
  const [state, update] = useDemoClassesState()
  const all = state.classes.map((item) => toStudentClass(state, item))
  const setMyStatus = (classId: string, status: MemberStatus) => update((current) => ({
    ...current,
    classes: current.classes.map((item) => {
      if (item.id !== classId) return item
      const others = item.members.filter((member) => member.id !== DEMO_STUDENT_ID)
      return { ...item, members: [...others, { ...NASIR, status }] }
    }),
  }))
  const myRequests: MyHelpRequest[] = state.requests.filter((request) => request.studentId === DEMO_STUDENT_ID && request.status === 'open')
    .map((request) => ({ id: request.id, subject: request.subject, status: request.status }))
  return {
    studentName: 'Nasir',
    classLevel: 7,
    myClasses: all.filter((item) => item.myStatus),
    openClasses: all.filter((item) => !item.myStatus && item.verified),
    myRequests,
    async askToJoin(classId) {
      setMyStatus(classId, 'pending')
    },
    async joinWithCode(code) {
      const target = load().classes.find((item) => item.code === code.trim().toUpperCase())
      if (!target) throw new Error('That code did not work. Check it with your teacher.')
      if (target.maxStudents - approved(target).length <= 0) throw new Error('This class is full.')
      setMyStatus(target.id, 'approved')
    },
    async answerInvite(classId, accept) {
      update((current) => {
        const target = current.classes.find((item) => item.id === classId)
        const mine = target?.members.find((member) => member.id === DEMO_STUDENT_ID && member.status === 'invited')
        if (!target || !mine) return current
        return {
          ...current,
          classes: current.classes.map((item) => item.id !== classId ? item : {
            ...item,
            members: accept
              ? item.members.map((member) => (member.id === DEMO_STUDENT_ID ? { ...member, status: 'approved' as const } : member))
              : item.members.filter((member) => member.id !== DEMO_STUDENT_ID),
          }),
          requests: accept ? current.requests.map((request) => (request.id === mine.requestId ? { ...request, status: 'matched' as const } : request)) : current.requests,
        }
      })
    },
    async postRequest(subject) {
      update((current) => current.requests.some((request) => request.studentId === DEMO_STUDENT_ID && request.subject === subject && request.status === 'open')
        ? current
        : { ...current, requests: [...current.requests, { id: newId('req'), studentId: DEMO_STUDENT_ID, subject, classLevel: 7, createdAt: new Date().toISOString(), status: 'open' }] })
    },
    async closeRequest(id) {
      update((current) => ({ ...current, requests: current.requests.map((request) => (request.id === id ? { ...request, status: 'closed' as const } : request)) }))
    },
  }
}

/** The live room, its class, and the trusted names of people in it. */
export function useDemoRoom(roomId: string) {
  const [state, update] = useDemoClassesState()
  const room = state.rooms.find((item) => item.id === roomId) ?? null
  const item = room ? state.classes.find((cls) => cls.id === room.classId) ?? null : null
  const endRoom = useCallback(() => {
    update((current) => ({ ...current, rooms: current.rooms.map((r) => (r.id === roomId ? { ...r, endedAt: new Date().toISOString() } : r)) }))
  }, [roomId, update])
  return {
    room,
    title: item ? `${item.subject} · Class ${item.classLevel}` : '',
    names: item ? new Map<string, string>([[item.mentorId, item.mentorName], ...approved(item).map((member) => [member.id, member.name] as [string, string])]) : null,
    mentorId: item?.mentorId ?? DEMO_MENTOR_ID,
    isMember: (id: string) => Boolean(item && (item.mentorId === id || approved(item).some((member) => member.id === id))),
    endRoom,
  }
}
