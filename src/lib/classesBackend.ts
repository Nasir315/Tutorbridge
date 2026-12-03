import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { BusFactory, Signal } from '../features/live/bus'
import type { EndSummary } from '../features/live/LiveRoom'
import type { HelpRequest, MemberStatus, MentorClass, MentorClassesData, MyHelpRequest, StudentClass, StudentClassesData, Subject } from '../features/classes/types'
import { collegeFromSignUp } from './backend'
import { requireSupabase } from './supabase'

/**
 * STUN only helps two browsers find each other; no video goes through it. VITE_STUN_URLS changes it.
 * Optional: a self-hosted TURN relay (for example coturn, open source) for strict networks: VITE_TURN_URLS,
 * VITE_TURN_USERNAME and VITE_TURN_CREDENTIAL. These end up in the browser, so use a relay-only account.
 */
export function iceServers(): RTCIceServer[] {
  const list = (value: unknown) => String(value ?? '').split(',').map((url) => url.trim()).filter(Boolean)
  const stun = list(import.meta.env.VITE_STUN_URLS || 'stun:stun.l.google.com:19302')
  const turn = list(import.meta.env.VITE_TURN_URLS)
  const servers: RTCIceServer[] = stun.length ? [{ urls: stun }] : []
  if (turn.length) servers.push({ urls: turn, username: String(import.meta.env.VITE_TURN_USERNAME ?? ''), credential: String(import.meta.env.VITE_TURN_CREDENTIAL ?? '') })
  return servers
}

function message(error: { message?: string } | null, fallback: string): string {
  const text = error?.message ?? ''
  // Our own database errors are short, plain sentences. Anything else gets a friendly fallback.
  return /^[A-Z][^{}<>]{3,90}\.$/.test(text) ? text : fallback
}

interface ClassRow { id: string; subject: Subject; class_level: number; weekly_slot: string; max_students: number; class_codes: { code: string } | null }

export function useMentorClasses(session: Session): MentorClassesData & { loading: boolean; error: string; refresh: () => Promise<void> } {
  const db = requireSupabase()
  const mentorId = session.user.id
  const [state, setState] = useState<{ name: string; college: string; verified: boolean; classes: MentorClass[]; requests: HelpRequest[] }>({
    name: (session.user.user_metadata?.name as string) || 'Mentor', college: '', verified: false, classes: [], requests: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    let mentor = (await db.from('mentors').select('name, college').eq('id', mentorId).maybeSingle()).data
    if (!mentor) {
      const name = (session.user.user_metadata?.name as string) || 'Mentor'
      await db.from('mentors').insert({ id: mentorId, name, college: collegeFromSignUp(session) })
      mentor = { name, college: collegeFromSignUp(session) }
    }
    const [verified, classRows, rooms, invited, requests] = await Promise.all([
      db.rpc('is_verified_mentor', { target: mentorId }),
      db.from('classes').select('id, subject, class_level, weekly_slot, max_students, class_codes(code)').order('created_at'),
      db.from('live_rooms').select('id, class_id').is('ended_at', null),
      db.from('class_members').select('class_id').eq('status', 'invited'),
      db.rpc('open_help_requests'),
    ])
    if (classRows.error) setError('Could not load your classes. Please refresh.')
    const rows = (classRows.data ?? []) as unknown as ClassRow[]
    const classes = await Promise.all(rows.map(async (row): Promise<MentorClass> => {
      const [roster, pending] = await Promise.all([
        db.rpc('class_roster', { target_class: row.id }),
        db.rpc('join_requests', { target_class: row.id }),
      ])
      type P = { student_id: string; display_name: string; class_level: number }
      return {
        id: row.id,
        subject: row.subject,
        classLevel: row.class_level,
        weeklySlot: row.weekly_slot,
        maxStudents: row.max_students,
        code: row.class_codes?.code ?? '',
        members: ((roster.data ?? []) as P[]).map((p) => ({ id: p.student_id, name: p.display_name, classLevel: p.class_level })),
        pending: ((pending.data ?? []) as P[]).map((p) => ({ id: p.student_id, name: p.display_name, classLevel: p.class_level })),
        invitedCount: (invited.data ?? []).filter((item) => item.class_id === row.id).length,
        liveRoomId: (rooms.data ?? []).find((room) => room.class_id === row.id)?.id ?? null,
      }
    }))
    type R = { id: string; subject: Subject; class_level: number; created_at: string; invited: boolean }
    setState({
      name: mentor.name,
      college: mentor.college ?? '',
      verified: Boolean(verified.data),
      classes,
      requests: ((requests.data ?? []) as R[]).map((r) => ({ id: r.id, subject: r.subject, classLevel: r.class_level, createdAt: r.created_at, invited: r.invited })),
    })
    setLoading(false)
  }, [db, mentorId, session])

  useEffect(() => {
    void Promise.resolve().then(refresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mentorId])

  async function call(fn: string, args: Record<string, unknown>, fallback: string) {
    const { data, error: rpcError } = await db.rpc(fn, args)
    if (rpcError) throw new Error(message(rpcError, fallback))
    await refresh()
    return data
  }

  return {
    mentorName: state.name,
    college: state.college,
    verified: state.verified,
    classes: state.classes,
    requests: state.requests,
    loading,
    error,
    refresh,
    async createClass(input) {
      const { error: insertError } = await db.from('classes').insert({
        mentor_id: mentorId, subject: input.subject, class_level: input.classLevel, weekly_slot: input.weeklySlot.trim(), max_students: input.maxStudents,
      })
      if (insertError) throw new Error('Could not make the class. Check the details.')
      await refresh()
    },
    async answerJoin(classId, studentId, approve) {
      await call('answer_join_request', { target_class: classId, target_student: studentId, approve }, 'Could not answer the request.')
    },
    async invite(classId, requestId) {
      await call('invite_to_class', { target_class: classId, target_request: requestId }, 'Could not send the invite.')
    },
    async startLive(classId) {
      return (await call('start_live_class', { target_class: classId }, 'Could not start the live class.')) as string
    },
  }
}

type StudentClassRow = {
  id: string; subject: Subject; class_level: number; weekly_slot: string; mentor_first_name: string; college: string | null
  verified?: boolean; seats_left?: number; my_status: MemberStatus | null; live_room_id?: string | null
}

function toStudentClass(row: StudentClassRow): StudentClass {
  return {
    id: row.id, subject: row.subject, classLevel: row.class_level, weeklySlot: row.weekly_slot, mentorFirstName: row.mentor_first_name,
    college: row.college ?? '', verified: row.verified ?? true, seatsLeft: row.seats_left ?? 0, myStatus: row.my_status, liveRoomId: row.live_room_id ?? null,
  }
}

export function useStudentClasses(session: Session): StudentClassesData & { loading: boolean } {
  const db = requireSupabase()
  const [state, setState] = useState<{ name: string; level: number; mine: StudentClass[]; open: StudentClass[]; requests: MyHelpRequest[] }>({ name: '', level: 7, mine: [], open: [], requests: [] })
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const [me, mine, open, requests] = await Promise.all([
      db.from('students').select('display_name, class_level').eq('id', session.user.id).maybeSingle(),
      db.rpc('my_classes'),
      db.rpc('list_open_classes'),
      db.from('help_requests').select('id, subject, status').eq('status', 'open').order('created_at'),
    ])
    setState({
      name: me.data?.display_name ?? '',
      level: me.data?.class_level ?? 7,
      mine: ((mine.data ?? []) as StudentClassRow[]).map(toStudentClass),
      open: ((open.data ?? []) as StudentClassRow[]).filter((row) => !row.my_status).map(toStudentClass),
      requests: (requests.data ?? []) as MyHelpRequest[],
    })
    setLoading(false)
  }, [db, session.user.id])

  useEffect(() => {
    void Promise.resolve().then(refresh)
    // Check for a live class every 20 seconds while this page is open.
    const timer = window.setInterval(() => void refresh(), 20_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  async function call(fn: string, args: Record<string, unknown>, fallback: string) {
    const { error } = await db.rpc(fn, args)
    if (error) throw new Error(message(error, fallback))
    await refresh()
  }

  return {
    studentName: state.name,
    classLevel: state.level,
    myClasses: state.mine,
    openClasses: state.open,
    myRequests: state.requests,
    loading,
    askToJoin: (classId) => call('ask_to_join', { target_class: classId }, 'Could not ask to join.'),
    joinWithCode: (code) => call('join_class_with_code', { join_code: code }, 'That code did not work. Check it with your teacher.'),
    answerInvite: (classId, accept) => call('answer_invite', { target_class: classId, accept }, 'Could not answer the invite.'),
    postRequest: (subject) => call('post_help_request', { wanted_subject: subject }, 'Could not post your request.'),
    async closeRequest(id) {
      await db.from('help_requests').update({ status: 'closed' }).eq('id', id)
      await refresh()
    },
  }
}

export interface RealRoom {
  id: string
  classId: string
  mentorId: string
  title: string
  names: Map<string, string>
}

/** Loads a live room. Row level security only returns it to the class's mentor and approved members. */
export async function loadRoom(roomId: string): Promise<RealRoom | null> {
  const db = requireSupabase()
  if (!/^[0-9a-f-]{36}$/.test(roomId)) return null
  const { data: room } = await db.from('live_rooms').select('id, class_id, mentor_id, ended_at').eq('id', roomId).maybeSingle()
  if (!room || room.ended_at) return null
  const [{ data: roster }, mine, { data: cls }] = await Promise.all([
    db.rpc('live_roster', { target_room: roomId }),
    db.rpc('my_classes'),
    db.from('classes').select('subject, class_level').eq('id', room.class_id).maybeSingle(),
  ])
  const fromStudent = ((mine.data ?? []) as StudentClassRow[]).find((row) => row.id === room.class_id)
  const subject = cls?.subject ?? fromStudent?.subject ?? 'Live class'
  const level = cls?.class_level ?? fromStudent?.class_level
  return {
    id: room.id,
    classId: room.class_id,
    mentorId: room.mentor_id,
    title: level ? `${subject} · Class ${level}` : subject,
    names: new Map(((roster ?? []) as { user_id: string; display_name: string }[]).map((row) => [row.user_id, row.display_name])),
  }
}

export async function roomEnded(roomId: string): Promise<boolean> {
  const { data } = await requireSupabase().from('live_rooms').select('ended_at').eq('id', roomId).maybeSingle()
  return !data || Boolean(data.ended_at)
}

export async function markAttendance(roomId: string): Promise<void> {
  const { error } = await requireSupabase().rpc('mark_attendance', { target_room: roomId })
  if (error) throw new Error('You are not in this live class.')
}

export async function endLiveClass(roomId: string): Promise<EndSummary> {
  const db = requireSupabase()
  const { data: sessionId, error } = await db.rpc('end_live_class', { target_room: roomId })
  if (error) throw new Error('Could not end the class. Try again.')
  if (!sessionId) {
    return { saved: false, minutes: 0, attendees: 0, note: 'A live class only counts when at least one student came and it lasted 5 minutes or more.' }
  }
  const [{ data: session }, { count }] = await Promise.all([
    db.from('mentor_sessions').select('minutes').eq('id', sessionId).maybeSingle(),
    db.from('session_attendance').select('student_id', { count: 'exact', head: true }).eq('session_id', sessionId),
  ])
  return { saved: true, minutes: session?.minutes ?? 0, attendees: count ?? 0, note: 'It is in Sessions & hours and on your certificate.' }
}

/** Real accounts: a private Supabase Realtime channel. Only people allowed by the database rules can join it. */
export function realtimeBus(roomId: string): BusFactory {
  return async (onSignal) => {
    const db = requireSupabase()
    await db.realtime.setAuth()
    const channel = db.channel(`live:${roomId}`, { config: { private: true, broadcast: { self: false } } })
    channel.on('broadcast', { event: 'signal' }, ({ payload }) => onSignal(payload as Signal))
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(status))
      })
    })
    return {
      send: (signal) => void channel.send({ type: 'broadcast', event: 'signal', payload: signal }),
      close: () => void db.removeChannel(channel),
    }
  }
}
