import { Link } from 'react-router-dom'
import { useState } from 'react'
import { SUBJECTS } from '../../supabase/functions/_shared/domain/types.ts'
import { useApp } from '../state/Store.tsx'
import { createStudent, linkGuardian, setAssignment, verifyMentor, type Profile } from '../state/model.ts'

export function AdminPeople() {
  const app = useApp()
  const mentors = app.db.profiles.filter((item) => item.role === 'mentor')
  const students = app.db.profiles.filter((item) => item.role === 'student')
  const guardians = app.db.profiles.filter((item) => item.role === 'guardian')
  return (
    <div className="stack">
      <h1>People</h1>
      <p className="muted">You can manage accounts. Textbook text and quiz questions are not shown here.</p>
      <Link className="btn dark" to="/admin/evidence">Evidence export</Link>
      {mentors.map((mentor) => <MentorCard key={mentor.id} mentor={mentor} />)}
      <AssignForm students={students} mentors={mentors} />
      <LinkForm students={students} guardians={guardians} />
      <CreateStudent />
    </div>
  )
}

function MentorCard({ mentor }: { mentor: Profile }) {
  const app = useApp()
  const [college, setCollege] = useState(mentor.collegeName ?? '')
  return (
    <form className="card stack" onSubmit={(event) => { event.preventDefault(); app.applyDb(verifyMentor(app.db, mentor.id, college, true)) }}>
      <b>{mentor.displayName}</b>
      <p className="muted">{mentor.verified ? 'Verified' : 'Not verified yet'}</p>
      <label>College name<input value={college} onChange={(event) => setCollege(event.target.value)} /></label>
      <button className="btn primary" type="submit">Mark verified</button>
    </form>
  )
}

function AssignForm({ students, mentors }: { students: Profile[]; mentors: Profile[] }) {
  const app = useApp()
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      app.applyDb(setAssignment(app.db, String(data.get('mentor')), String(data.get('student')), true))
    }}>
      <h2>Assign a mentor</h2>
      <label>Mentor<select name="mentor">{mentors.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}</select></label>
      <label>Student<select name="student">{students.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}</select></label>
      <button className="btn ghost" type="submit">Assign</button>
    </form>
  )
}

function LinkForm({ students, guardians }: { students: Profile[]; guardians: Profile[] }) {
  const app = useApp()
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      app.applyDb(linkGuardian(app.db, String(data.get('guardian')), String(data.get('student'))))
    }}>
      <h2>Link a guardian</h2>
      <label>Guardian<select name="guardian">{guardians.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}</select></label>
      <label>Student<select name="student">{students.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}</select></label>
      <button className="btn ghost" type="submit">Link</button>
    </form>
  )
}

function CreateStudent() {
  const app = useApp()
  const [message, setMessage] = useState<string | null>(null)
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const result = createStudent(app.db, String(data.get('username')), String(data.get('name')), Number(data.get('class')), 'en')
      if (result.error) setMessage(result.error === 'taken' ? 'That username is taken.' : 'Use a short username of letters and numbers.')
      else {
        app.applyDb(result.db)
        setMessage('Student created. They stay off until a guardian agrees. The PIN is set in the full login, not stored in the demo.')
      }
    }}>
      <h2>New student</h2>
      <label>Nickname<input name="name" required /></label>
      <label>Username<input name="username" required /></label>
      <label>Class
        <select name="class">{[6, 7, 8, 9, 10].map((level) => <option key={level} value={level}>{level}</option>)}</select>
      </label>
      <button className="btn primary" type="submit">Create</button>
      {message ? <p role="status">{message}</p> : null}
      <p className="muted">Subjects used in quizzes: {SUBJECTS.join(', ')}.</p>
    </form>
  )
}

