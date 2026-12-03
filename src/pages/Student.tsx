import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { PRACTICE_PAGES } from '../../supabase/functions/_shared/domain/passages.ts'
import { SUBJECTS, type GenOptions } from '../../supabase/functions/_shared/domain/types.ts'
import { PLANT_PAGE } from '../../supabase/functions/_shared/domain/passages.ts'
import { compressImage } from '../features/capture/compressImage.ts'
import { enqueueUpload, shouldQueue } from '../features/pwa/uploadQueue.ts'
import { speak } from '../lib/speech.ts'
import { dueCards, finishedThisWeek, studentBadges, topicStats, useApp } from '../state/Store.tsx'
import { answersMatch, askWhy, confirmSession, fileReport, profileById, recordAttempt, saveSimpler, SELF_HARM_MESSAGE } from '../state/model.ts'

function waiting(status: string | undefined) {
  return status !== 'active'
}

export function StudentHome() {
  const app = useApp()
  const me = app.me
  if (!me) return null
  if (waiting(me.status)) {
    return (
      <div className="stack">
        <h1>Hello {me.displayName}</h1>
        <div className="card">
          <p>{app.t('waiting')}</p>
          <p className="muted">You can look around after a parent agrees. Nothing is shared before that.</p>
        </div>
      </div>
    )
  }
  const topics = topicStats(app.db, me.id)
  const due = dueCards(app.db, me.id)
  const goal = app.db.goals.find((item) => item.studentId === me.id)
  const done = finishedThisWeek(app.db, me.id)
  const mentor = app.db.assignments.find((item) => item.studentId === me.id && item.active)
  const mentorName = mentor ? profileById(app.db, mentor.mentorId)?.displayName : null
  return (
    <div className="stack">
      <h1>Hello {me.displayName}</h1>
      <p className="muted">{mentorName ? `${mentorName} can check your quizzes and talk about the lines you missed.` : 'An admin will connect a mentor.'}</p>
      <Link className="btn primary full" to="/student/learn">{app.t('keep')}</Link>
      <section className="card stack">
        <h2>{app.t('revision')}</h2>
        {due.length === 0 ? <p className="muted">Nothing to repeat today.</p> : due.map((card) => {
          const question = app.db.questions.find((item) => item.id === card.questionId)
          return <Link key={card.questionId} className="btn ghost" to={`/student/revise/${card.questionId}`}>{question?.topic ?? 'Practice'}</Link>
        })}
      </section>
      <section className="card stack">
        <h2>{app.t('weak')}</h2>
        <p className="muted">{app.t('rule')}</p>
        {topics.length === 0 ? <p className="muted">Finish a quiz to see a topic.</p> : topics.map((topic) => (
          <p key={topic.name}><b>{topic.name}.</b> {topic.plain}</p>
        ))}
      </section>
      <section className="card">
        <h2>{app.t('goal')}</h2>
        <p>{done} of {goal?.target ?? 3} quizzes finished this week. This counts practice. Missing a day changes nothing.</p>
      </section>
      <section className="row">
        {studentBadges(app.db, me.id).map((badge) => <span key={badge.id} className="tag g">{badge.label}</span>)}
      </section>
      <SessionConfirm />
    </div>
  )
}

function SessionConfirm() {
  const app = useApp()
  const [pin, setPin] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const waiting = app.db.sessions.find((session) => session.studentId === app.me?.id && !session.confirmedByStudent && !session.guardianConfirmed)
  if (!app.me) return null
  if (!waiting) return message ? <p role="status">{message}</p> : null
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault()
      const result = confirmSession(app.db, waiting.id, 'student', pin)
      if (result.error) setMessage(result.error)
      else {
        app.applyDb(result.db)
        setMessage('Confirmed. The sample PIN is 111111.')
      }
    }}>
      <h2>Confirm a mentor session</h2>
      <p className="muted">Sample PIN: 111111. It is not a real account.</p>
      <label>PIN<input value={pin} onChange={(event) => setPin(event.target.value)} inputMode="numeric" /></label>
      <button className="btn primary" type="submit">Confirm</button>
      {message ? <p role="status">{message}</p> : null}
    </form>
  )
}

export function LearnPage() {
  const app = useApp()
  const navigate = useNavigate()
  if (waiting(app.me?.status)) return <StudentHome />
  return (
    <div className="stack">
      <h1>{app.t('learn')}</h1>
      <Link className="btn primary full" to="/student/scan">{app.t('scan')}</Link>
      <Link className="btn dark full" to="/student/paste">{app.t('paste')}</Link>
      <Link className="btn ghost full" to="/student/curiosity">{app.t('ask')}</Link>
      <Link className="btn ghost full" to="/student/kit">Curiosity Kit</Link>
      <section className="card stack">
        <h2>Practice pages</h2>
        <p className="muted">These are made-up pages, not a published textbook.</p>
        {PRACTICE_PAGES.map((page) => (
          <button key={page.id} className="btn ghost" type="button" onClick={() => {
            if (!app.me) return
            const result = app.makeQuiz(app.db, app.me.id, app.me.id, page.text, {
              classLevel: page.classLevel,
              subject: page.subject,
              language: page.language,
              count: 5,
              difficulty: 'easy',
            }, 'paste')
            app.applyDb(result.db)
            if (result.quizId) navigate(`/student/quiz/${result.quizId}`)
          }}>{page.title}</button>
        ))}
      </section>
    </div>
  )
}

export function PastePage() {
  const app = useApp()
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [subject, setSubject] = useState<(typeof SUBJECTS)[number]>('Science')
  const [message, setMessage] = useState<string | null>(null)
  if (!app.me) return null
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault()
        if (!app.me) return
        if (shouldQueue(navigator.onLine, app.demo)) {
          void enqueueUpload({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), text, subject })
          setMessage('You are offline. The words are saved on this phone and can be sent when you are online.')
          return
        }
        const options: GenOptions = { classLevel: app.me.classLevel ?? 8, subject, language: app.language, count: 5, difficulty: 'easy' }
        const result = app.makeQuiz(app.db, app.me.id, app.me.id, text, options, 'paste')
        app.applyDb(result.db)
        if (result.safety === 'self_harm') setMessage(SELF_HARM_MESSAGE)
        else if (result.error === 'short') setMessage('Paste a bit more of the page. About a short paragraph is enough.')
        else if (result.error === 'limit') setMessage('That is enough new quizzes for today. You can still practise old ones.')
        else if (result.error) setMessage('Those words cannot become a quiz.')
        else if (result.quizId) navigate(`/student/quiz/${result.quizId}`)
      }}
    >
      <h1>{app.t('paste')}</h1>
      <label>Words from your page<textarea value={text} onChange={(event) => setText(event.target.value)} /></label>
      <div className="row" role="group" aria-label="Subject">
        {SUBJECTS.map((item) => (
          <button key={item} className={`btn ${subject === item ? 'dark' : 'ghost'}`} type="button" onClick={() => setSubject(item)}>{item}</button>
        ))}
      </div>
      <button className="btn primary" type="submit">Make a quiz</button>
      {message ? <p role="status">{message}</p> : null}
    </form>
  )
}

export function ScanPage() {
  const app = useApp()
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(1)
  const [info, setInfo] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  if (!app.me) return null
  return (
    <div className="stack">
      <h1>{app.t('scan')}</h1>
      <label>Photo of the page
        <input type="file" accept="image/*" capture="environment" onChange={(event) => {
          const next = event.target.files?.[0] ?? null
          setFile(next)
          setPreview(next ? URL.createObjectURL(next) : null)
        }} />
      </label>
      {preview ? <img src={preview} alt="The page you chose, before it is cropped" style={{ width: '100%', borderRadius: 16 }} /> : null}
      {file ? (
        <>
          <label>Top of the crop
            <input aria-label="Top of the crop" type="range" min={0} max={80} value={Math.round(top * 100)} onChange={(event) => setTop(Number(event.target.value) / 100)} />
          </label>
          <label>How much to keep
            <input aria-label="How much to keep" type="range" min={20} max={100} value={Math.round(height * 100)} onChange={(event) => setHeight(Number(event.target.value) / 100)} />
          </label>
          <button className="btn primary" type="button" onClick={() => {
            const me = app.me
            if (!file || !me) return
            void compressImage(file, { top, height }).then((compressed) => {
              setInfo(`Photo ready. ${Math.round(compressed.blob.size / 1024)} KB JPEG, ${compressed.width}×${compressed.height}. A new JPEG does not keep the camera location note.`)
              const options: GenOptions = { classLevel: me.classLevel ?? 8, subject: 'Science', language: app.language, count: 5, difficulty: 'easy' }
              const result = app.makeQuiz(app.db, me.id, me.id, PLANT_PAGE, options, 'scan')
              app.applyDb(result.db)
              if (result.quizId) navigate(`/student/quiz/${result.quizId}?demoPhoto=1`)
            }).catch(() => setInfo('That photo could not be prepared. Try another one.'))
          }}>Use this photo</button>
        </>
      ) : null}
      {info ? <p role="status">{info}</p> : null}
      <p className="muted">{app.t('photoNote')}</p>
    </div>
  )
}

export function QuizPage() {
  const app = useApp()
  const { quizId = '' } = useParams()
  const navigate = useNavigate()
  const quiz = app.db.quizzes.find((item) => item.id === quizId)
  const source = app.db.sources.find((item) => item.id === quiz?.sourceId)
  const questions = app.db.questions.filter((item) => item.quizId === quizId).sort((a, b) => a.position - b.position)
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState('')
  const [checked, setChecked] = useState(false)
  const [flagged, setFlagged] = useState(false)
  const [show, setShow] = useState(false)
  const [voice, setVoice] = useState<string | null>(null)
  const [answers, setAnswers] = useState<{ questionId: string; answer: string; correct: boolean; flagged: boolean }[]>([])
  const started = useMemo(() => Date.now(), [])
  const question = questions[index]
  if (!quiz || !source || !question || !app.me) return <p>That quiz is not on this phone.</p>
  if (quiz.assigned && quiz.reviewStatus !== 'approved' && app.role === 'student') {
    return <div className="card stack"><p>Your mentor is still checking this quiz.</p><Link className="btn primary" to="/student/learn">{app.t('learn')}</Link></div>
  }
  const correct = answersMatch(question, picked)
  const demoPhoto = new URLSearchParams(window.location.search).get('demoPhoto')
  const liveQuestion = app.db.questions.find((item) => item.id === question.id) ?? question
  return (
    <div className="stack">
      {demoPhoto ? <p className="banner">{app.t('photoNote')}</p> : null}
      <p className="muted">Question {index + 1} of {questions.length}</p>
      <h1 style={{ fontSize: 28 }}>{liveQuestion.prompt}</h1>
      <button className="btn ghost" type="button" onClick={() => {
        const result = speak(liveQuestion.prompt, app.language)
        setVoice(result.ok ? null : result.reason === 'no-kannada-voice' ? app.t('voiceMissing') : app.t('noSpeech'))
      }}>Read it</button>
      {voice ? <p role="status">{voice}</p> : null}
      {liveQuestion.type === 'mcq' || liveQuestion.type === 'true_false' ? liveQuestion.options.map((option) => (
        <button key={option} className={`btn option ${picked === option ? 'dark' : 'ghost'}`} type="button" onClick={() => { if (!checked) setPicked(option) }}>{option}</button>
      )) : (
        <label>Your answer<input value={picked} onChange={(event) => setPicked(event.target.value)} disabled={checked} /></label>
      )}
      {!checked ? (
        <>
          <p className="muted">{app.t('hint')}: {liveQuestion.topic}</p>
          <button className="btn primary" type="button" disabled={!picked.trim()} onClick={() => setChecked(true)}>{app.t('check')}</button>
        </>
      ) : (
        <div className="card stack">
          <p><b>{correct ? app.t('yes') : app.t('no')}</b></p>
          <p>{liveQuestion.simpler ?? liveQuestion.explanation}</p>
          <p className="tag">{app.t('ai')}</p>
          <div className="row">
            <button className="btn ghost" type="button" onClick={() => setShow((value) => !value)}>{app.t('where')}</button>
            <button className="btn ghost" type="button" onClick={() => app.applyDb(saveSimpler(app.db, liveQuestion.id, app.language))}>{app.t('simpler')}</button>
            <button className="btn ghost" type="button" onClick={() => app.applyDb(fileReport(app.db, app.me!.id))}>{app.t('report')}</button>
          </div>
          {show ? <p>Page: {highlight(source.text, liveQuestion.source_quote)}</p> : null}
          <button className="btn ghost" type="button" onClick={() => setFlagged(true)}>Practice this again</button>
          <button className="btn primary" type="button" onClick={() => {
            const nextAnswers = [...answers, { questionId: liveQuestion.id, answer: picked, correct, flagged }]
            if (index + 1 >= questions.length) {
              const minutes = Math.max(1, Math.round((Date.now() - started) / 60000))
              const saved = recordAttempt(app.db, app.me!.id, quiz.id, nextAnswers, minutes)
              app.applyDb(saved.db)
              navigate(`/student/results/${saved.attemptId}`)
              return
            }
            setAnswers(nextAnswers)
            setIndex(index + 1)
            setPicked('')
            setChecked(false)
            setFlagged(false)
            setShow(false)
          }}>{app.t('next')}</button>
        </div>
      )}
      {quiz.reviewStatus === 'pending' ? <p className="muted">Your mentor can still check this quiz.</p> : <p className="muted">Your mentor has looked at this quiz.</p>}
    </div>
  )
}

function highlight(text: string, quote: string) {
  const index = text.indexOf(quote)
  if (index < 0) return text
  return (
    <>
      {text.slice(0, index)}
      <mark>{quote}</mark>
      {text.slice(index + quote.length)}
    </>
  )
}

export function ResultsPage() {
  const app = useApp()
  const { attemptId = '' } = useParams()
  const attempt = app.db.attempts.find((item) => item.id === attemptId)
  const topics = app.me ? topicStats(app.db, app.me.id).filter((topic) => topic.label !== 'steady') : []
  if (!attempt) return <p>That result is not here.</p>
  return (
    <div className="stack">
      <h1>{attempt.score ?? 0}%</h1>
      <p className="muted">This is what to look at again, not a rank.</p>
      {topics.map((topic) => <div key={topic.name} className="card"><b>{topic.name}</b><p>{topic.plain}</p></div>)}
      <Link className="btn primary" to="/student">{app.t('home')}</Link>
      <Link className="btn ghost" to="/student/how">How this quiz was made</Link>
    </div>
  )
}

export function RevisePage() {
  const app = useApp()
  const { questionId = '' } = useParams()
  const question = app.db.questions.find((item) => item.id === questionId)
  const [picked, setPicked] = useState('')
  const [done, setDone] = useState(false)
  if (!question || !app.me) return <p>That card is not here.</p>
  const correct = answersMatch(question, picked)
  return (
    <div className="stack">
      <h1 style={{ fontSize: 28 }}>{question.prompt}</h1>
      {question.options.length ? question.options.map((option) => (
        <button key={option} className={`btn option ${picked === option ? 'dark' : 'ghost'}`} type="button" onClick={() => setPicked(option)}>{option}</button>
      )) : <label>Your answer<input value={picked} onChange={(event) => setPicked(event.target.value)} /></label>}
      {!done ? (
        <button className="btn primary" type="button" disabled={!picked} onClick={() => {
          const saved = recordAttempt(app.db, app.me!.id, question.quizId, [{ questionId: question.id, answer: picked, correct, flagged: false }], 1)
          app.applyDb(saved.db)
          setDone(true)
        }}>{app.t('check')}</button>
      ) : <p>{correct ? app.t('yes') : app.t('no')} {question.explanation}</p>}
      <Link className="btn ghost" to="/student">{app.t('back')}</Link>
    </div>
  )
}

export function HowPage() {
  const app = useApp()
  const quiz = [...app.db.quizzes].reverse().find((item) => app.db.sources.find((row) => row.id === item.sourceId)?.studentId === app.me?.id)
  const steps = [
    quiz?.pipeline.input === 'scan' ? '1. A photo was chosen on this phone.' : '1. Words were pasted from a page.',
    `2. Text found: ${quiz?.pipeline.characters ?? 0} characters. The photo is not kept.`,
    `3. Questions made: ${quiz?.pipeline.kept ?? 0}.`,
    `4. Each answer was checked against the page. Dropped: ${quiz?.pipeline.dropped ?? 0}.`,
  ]
  return (
    <div className="stack">
      <h1>How it thinks</h1>
      {steps.map((step) => <div key={step} className="card">{step}</div>)}
      <p className="muted">The questions use the page you gave. They are not a free chat.</p>
    </div>
  )
}

export function CuriosityPage() {
  const app = useApp()
  const [text, setText] = useState('')
  const [reply, setReply] = useState<string | null>(null)
  if (!app.me) return null
  const mine = app.db.curiosity.filter((item) => item.studentId === app.me?.id)
  const latest = mine.at(-1)
  return (
    <div className="stack">
      <h1>{app.t('ask')}</h1>
      <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        if (!app.me) return
        const result = askWhy(app.db, app.me.id, text, app.language)
        app.applyDb(result.db)
        setReply(result.message)
        setText('')
      }}>
        <label>What are you wondering?<textarea value={text} onChange={(event) => setText(event.target.value)} /></label>
        <button className="btn primary" type="submit">{app.t('ask')}</button>
      </form>
      {reply ? (
        <div className="card stack">
          <p>{reply}</p>
          <span className="tag">{app.t('ai')}</span>
          <button className="btn ghost" type="button" onClick={() => app.me && app.applyDb(fileReport(app.db, app.me.id))}>{app.t('report')}</button>
        </div>
      ) : null}
      {latest?.experiment ? (
        <div className="card stack">
          <h2>A safe thing to try at home</h2>
          <p><b>Materials.</b> {latest.experiment.materials.join(', ')}</p>
          <ol>{latest.experiment.steps.map((step) => <li key={step}>{step}</li>)}</ol>
          <p><b>Observe.</b> {latest.experiment.observe}</p>
          <p><b>Why.</b> {latest.experiment.why}</p>
          <p><b>Safety.</b> {latest.experiment.safety}</p>
        </div>
      ) : null}
      <section className="card stack">
        <h2>Curiosity notebook</h2>
        <p>{Math.min(mine.length, 100)} of 100 questions</p>
        <div style={{ height: 12, background: 'var(--line)', borderRadius: 99 }} aria-label="Progress toward 100 questions">
          <div style={{ width: `${Math.min(100, mine.length)}%`, height: '100%', background: 'var(--blue)', borderRadius: 99 }} />
        </div>
        {mine.map((item) => <p key={item.id}>{item.question}</p>)}
      </section>
    </div>
  )
}
