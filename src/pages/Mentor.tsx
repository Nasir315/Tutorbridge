import { Link, useParams } from 'react-router-dom'
import { useState } from 'react'
import { SUBJECTS, type Difficulty, type GenOptions } from '../../supabase/functions/_shared/domain/types.ts'
import { countedHours } from '../../supabase/functions/_shared/domain/certificates.ts'
import { finishedThisWeek, mentorLines, topicStats, useApp } from '../state/Store.tsx'
import { addNote, approveQuiz, editQuestion, logWorksheet, makeQuiz, profileById, setGoal } from '../state/model.ts'

export function MentorHome() {
  const app = useApp()
  const me = app.me
  if (!me) return null
  if (!me.verified) {
    return (
      <div className="card stack">
        <h1>Hello {me.displayName}</h1>
        <p>An admin still needs to confirm your college. Until then you cannot see a student's pages.</p>
      </div>
    )
  }
  const students = app.db.assignments.filter((item) => item.mentorId === me.id && item.active).map((item) => profileById(app.db, item.studentId)).filter((item) => item !== undefined)
  return (
    <div className="stack">
      <h1>Your students</h1>
      <p className="muted">You see only the students an admin assigned to you. Scores are for the next conversation, not a ranking.</p>
      {students.map((student) => {
        const weak = topicStats(app.db, student.id).filter((topic) => topic.label === 'weak')
        const last = [...app.db.attempts].reverse().find((attempt) => attempt.studentId === student.id && attempt.score !== null)
        return (
          <Link key={student.id} className="card" to={`/mentor/students/${student.id}`}>
            <b>{student.displayName}</b>
            <p className="muted">Class {student.classLevel}. Last score {last?.score ?? 'none'}%. Weak: {weak.map((topic) => topic.name).join(', ') || 'none yet'}.</p>
          </Link>
        )
      })}
    </div>
  )
}

export function MentorStudent() {
  const app = useApp()
  const { studentId = '' } = useParams()
  const student = profileById(app.db, studentId)
  const [note, setNote] = useState('')
  const [chapter, setChapter] = useState('')
  const [text, setText] = useState('')
  const [subject, setSubject] = useState<(typeof SUBJECTS)[number]>('Science')
  const [count, setCount] = useState<5 | 10>(5)
  const [difficulty, setDifficulty] = useState<Difficulty>('easy')
  const [goal, setGoalValue] = useState(3)
  const [message, setMessage] = useState<string | null>(null)
  if (!app.me || !student) return <p>That student is not assigned to you.</p>
  const lines = mentorLines(app.db, student.id)
  const quizzes = app.db.quizzes.filter((quiz) => app.db.sources.some((source) => source.id === quiz.sourceId && source.studentId === student.id))
  const alerts = app.db.alerts.filter((alert) => alert.studentId === student.id && !alert.seenAt)
  return (
    <div className="stack">
      <h1>{student.displayName}</h1>
      {alerts.map((alert) => (
        <p key={alert.id} className="banner" role="status">
          {alert.kind === 'self_harm' ? 'A child needs a trusted adult. The words were not stored.' : 'A report was filed on an AI answer. The answer text is not copied here.'}
        </p>
      ))}
      <section className="card stack">
        <h2>Ideas for your next talk</h2>
        <p className="muted">From this child's answers. Not written by AI.</p>
        {lines.map((line) => <p key={line}>{line}</p>)}
      </section>
      <section className="card stack">
        <h2>Quizzes to check</h2>
        {quizzes.map((quiz) => (
          <div key={quiz.id} className="stack">
            <p>{quiz.assigned ? 'You assigned this.' : 'The student made this.'} {quiz.reviewStatus === 'approved' ? 'Checked.' : 'Not checked yet.'}</p>
            {app.db.questions.filter((question) => question.quizId === quiz.id).map((question) => (
              <QuestionEditor key={question.id} questionId={question.id} />
            ))}
            {quiz.reviewStatus !== 'approved' ? (
              <button className="btn primary" type="button" onClick={() => app.applyDb(approveQuiz(app.db, quiz.id))}>I checked this</button>
            ) : null}
          </div>
        ))}
      </section>
      <form className="card stack" onSubmit={(event) => {
        event.preventDefault()
        const options: GenOptions = { classLevel: student.classLevel ?? 8, subject, language: student.language, count, difficulty }
        const result = makeQuiz(app.db, app.me!.id, student.id, text, options, 'mentor')
        app.applyDb(result.db)
        setMessage(result.quizId ? 'Quiz saved. It stays hidden from the student until you press I checked this.' : 'That page was too short or not usable.')
      }}>
        <h2>Assign a chapter quiz</h2>
        <label>Chapter words<textarea value={text} onChange={(event) => setText(event.target.value)} /></label>
        <label>Subject
          <select value={subject} onChange={(event) => setSubject(event.target.value as (typeof SUBJECTS)[number])}>
            {SUBJECTS.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Questions
          <select value={count} onChange={(event) => setCount(event.target.value === '10' ? 10 : 5)}>
            <option value={5}>5</option>
            <option value={10}>10</option>
          </select>
        </label>
        <label>Difficulty
          <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>
            <option value="easy">easy</option>
            <option value="medium">medium</option>
            <option value="hard">hard</option>
          </select>
        </label>
        <button className="btn primary" type="submit">Make it for checking</button>
        {message ? <p role="status">{message}</p> : null}
      </form>
      <form className="card stack" onSubmit={(event) => { event.preventDefault(); app.applyDb(addNote(app.db, app.me!.id, student.id, note)); setNote('') }}>
        <h2>Note</h2>
        <label>For you, not a message to the child<textarea value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <button className="btn ghost" type="submit">Save note</button>
        {app.db.notes.filter((item) => item.studentId === student.id).map((item) => <p key={item.id}>{item.note}</p>)}
      </form>
      <form className="card stack" onSubmit={(event) => { event.preventDefault(); app.applyDb(setGoal(app.db, app.me!.id, student.id, goal)) }}>
        <h2>Weekly goal</h2>
        <p>{finishedThisWeek(app.db, student.id)} finished this week.</p>
        <label>Quizzes to finish
          <input type="number" min={1} max={7} value={goal} onChange={(event) => setGoalValue(Number(event.target.value))} />
        </label>
        <button className="btn ghost" type="submit">Set goal</button>
      </form>
      <form className="card stack" onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        app.applyDb(logWorksheet(app.db, student.id, String(data.get('chapter')), Number(data.get('score')), Number(data.get('minutes')), 'worksheet'))
        setChapter('')
      }}>
        <h2>Log a hand-made worksheet</h2>
        <label>Chapter<input name="chapter" value={chapter} onChange={(event) => setChapter(event.target.value)} /></label>
        <label>Score<input name="score" type="number" min={0} max={100} defaultValue={0} /></label>
        <label>Minutes<input name="minutes" type="number" min={1} defaultValue={10} /></label>
        <button className="btn ghost" type="submit">Save minutes</button>
      </form>
      <Link className="btn dark" to={`/mentor/students/${student.id}/report`}>Print weekly report</Link>
      <section className="card stack">
        <h2>Before and after</h2>
        {['Plant water', 'Fractions'].map((chapter) => {
          const pre = app.db.assessments.find((item) => item.studentId === student.id && item.chapter === chapter && item.kind === 'pre')
          const post = app.db.assessments.find((item) => item.studentId === student.id && item.chapter === chapter && item.kind === 'post')
          return (
            <div key={chapter}>
              <p>{chapter}</p>
              <p>Before {pre?.score ?? 0}</p>
              <div style={{ height: 12, background: '#E3E9F3', borderRadius: 99 }}><div style={{ width: `${pre?.score ?? 0}%`, height: '100%', background: '#6B7690' }} /></div>
              <p>After {post?.score ?? 0}</p>
              <div style={{ height: 12, background: '#E3E9F3', borderRadius: 99 }}><div style={{ width: `${post?.score ?? 0}%`, height: '100%', background: '#2B50E6' }} /></div>
            </div>
          )
        })}
        <button className="btn ghost" type="button" onClick={() => {
          const rows = app.db.assessments.filter((item) => item.studentId === student.id).map((item) => ({
            research_code: student.researchCode,
            chapter: item.chapter,
            kind: item.kind,
            score: item.score,
            minutes: item.minutes ?? '',
            taken_at: item.takenAt,
          }))
          const header = Object.keys(rows[0] ?? {})
          const csv = [header.join(','), ...rows.map((row) => header.map((key) => JSON.stringify(row[key as keyof typeof row] ?? '')).join(','))].join('\n')
          const blob = new Blob([csv], { type: 'text/csv' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = 'tutorbridge-evidence.csv'
          link.click()
          URL.revokeObjectURL(url)
        }}>Download evidence CSV</button>
      </section>
      <section className="card stack">
        <h2>Curiosity Kit</h2>
        {app.db.devices.filter((device) => device.ownerStudentId === student.id).map((device) => {
          const last = app.db.readings.filter((reading) => reading.deviceId === device.id).sort((a, b) => a.takenAt.localeCompare(b.takenAt)).at(-1)
          const stale = !last || Date.now() - new Date(last.takenAt).getTime() > 15 * 60_000
          return <p key={device.id}>{device.name}. Last reading {last ? last.takenAt.slice(0, 16).replace('T', ' ') : 'never'}. {stale ? 'No reading for 15 minutes.' : 'Recent reading.'}</p>
        })}
      </section>
      <SessionBlock studentId={student.id} />
    </div>
  )
}

function SessionBlock({ studentId }: { studentId: string }) {
  const app = useApp()
  const sessions = app.db.sessions.filter((session) => session.mentorId === app.me?.id)
  const totals = countedHours(sessions.map((session) => ({
    mentorId: session.mentorId,
    studentId: session.studentId,
    startedAt: session.startedAt,
    minutes: session.minutes,
    confirmed: session.confirmedByStudent || session.guardianConfirmed,
  })), app.me?.id ?? '')
  const rows = sessions.filter((session) => session.confirmedByStudent || session.guardianConfirmed).map((session) => ({
    date: session.startedAt.slice(0, 10),
    minutes: session.minutes,
    topics: session.topics,
    studentNumber: 1,
  }))
  return (
    <section className="card stack">
      <h2>Sessions and certificate</h2>
      <p>Counted hours: {totals.hours}. Confirmed sessions: {totals.sessionCount}. Students counted: {totals.studentCount}. A day counts at most 3 hours.</p>
      {sessions.filter((session) => session.studentId === studentId).map((session) => (
        <p key={session.id}>{session.startedAt.slice(0, 10)} · {session.minutes} min · {session.topics} · {session.confirmedByStudent || session.guardianConfirmed ? 'confirmed' : 'waiting for a confirm'}</p>
      ))}
      {totals.hours >= 10 ? (
        <button className="btn primary" type="button" onClick={() => {
          const cert = app.db.certificates.find((item) => item.mentorId === app.me?.id && !item.revoked)
          if (!cert) return
          void import('../lib/pdf.ts').then(({ downloadCertificatePdf }) => downloadCertificatePdf({
            mentorName: cert.mentorName,
            collegeName: cert.collegeName,
            totalHours: cert.totalHours,
            totalSessions: cert.totalSessions,
            studentsCount: cert.studentsCount,
            periodStart: cert.periodStart,
            periodEnd: cert.periodEnd,
            signedBy: cert.signedBy,
            code: cert.code,
            origin: window.location.origin,
          }))
        }}>Generate certificate</button>
      ) : <p>Generate certificate appears after 10 counted hours.</p>}
      <button className="btn ghost" type="button" onClick={() => {
        void import('../lib/pdf.ts').then(({ activityCsv }) => {
        const csv = activityCsv(rows)
        const blob = new Blob([csv], { type: 'text/csv' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'tutorbridge-activity.csv'
        link.click()
        URL.revokeObjectURL(url)
        })
      }}>Download activity CSV</button>
      <button className="btn ghost" type="button" onClick={() => void import('../lib/pdf.ts').then(({ downloadActivityPdf }) => downloadActivityPdf(rows, app.me?.displayName ?? 'Mentor'))}>Download activity PDF</button>
      <p className="muted">The log uses student numbers, not names. It does not award activity points.</p>
    </section>
  )
}

function QuestionEditor({ questionId }: { questionId: string }) {
  const app = useApp()
  const question = app.db.questions.find((item) => item.id === questionId)
  const [prompt, setPrompt] = useState(question?.prompt ?? '')
  const [answer, setAnswer] = useState(question?.answer ?? '')
  const [explanation, setExplanation] = useState(question?.explanation ?? '')
  const [error, setError] = useState<string | null>(null)
  if (!question) return null
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault()
      const result = editQuestion(app.db, questionId, { prompt, answer, explanation })
      if (result.error) setError(result.error)
      else {
        app.applyDb(result.db)
        setError(null)
      }
    }}>
      <label>Prompt<textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
      <label>Answer<input value={answer} onChange={(event) => setAnswer(event.target.value)} /></label>
      <label>Explanation<textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} /></label>
      <button className="btn ghost" type="submit">Save edit</button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  )
}

export function WeeklyReport() {
  const app = useApp()
  const { studentId = '' } = useParams()
  const student = profileById(app.db, studentId)
  if (!student) return null
  const topics = topicStats(app.db, student.id)
  const notes = app.db.notes.filter((item) => item.studentId === student.id)
  return (
    <article className="stack">
      <h1>Week for {student.displayName}</h1>
      <p>Quizzes finished this week: {finishedThisWeek(app.db, student.id)}.</p>
      {topics.map((topic) => <p key={topic.name}>{topic.name}: {topic.plain}</p>)}
      <h2>Notes</h2>
      {notes.map((note) => <p key={note.id}>{note.note}</p>)}
      <button className="btn primary no-print" type="button" onClick={() => window.print()}>Print</button>
    </article>
  )
}
