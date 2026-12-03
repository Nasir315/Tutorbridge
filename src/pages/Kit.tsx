import { useEffect, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { readingQuiz, soilLabel } from '../../supabase/functions/_shared/domain/sensors.ts'
import { useApp } from '../state/Store.tsx'
import { askWhy } from '../state/model.ts'

export function KitPage() {
  const app = useApp()
  const [hours, setHours] = useState<6 | 72>(6)
  const [tick, setTick] = useState(0)
  const [prediction, setPrediction] = useState('')
  const [explain, setExplain] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [quizOn, setQuizOn] = useState(false)
  const [picked, setPicked] = useState<Record<number, string>>({})
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  if (!app.me) return null
  const device = app.db.devices.find((item) => item.ownerStudentId === app.me?.id)
  const now = Date.now()
  void tick
  const readings = app.db.readings.filter((item) => item.deviceId === device?.id && new Date(item.takenAt).getTime() >= now - hours * 3_600_000)
  const latest = [...app.db.readings].filter((item) => item.deviceId === device?.id).sort((a, b) => a.takenAt.localeCompare(b.takenAt)).at(-1)
  const chart = readings.map((item) => ({
    time: item.takenAt.slice(5, 16).replace('T', ' '),
    soil: item.soilPct,
    temperature: item.temperatureC,
    humidity: item.humidityPct,
    light: item.lightPct,
  }))
  const questions = readingQuiz(readings.map((item) => ({
    takenAt: item.takenAt,
    temperatureC: item.temperatureC,
    humidityPct: item.humidityPct,
    lightPct: item.lightPct,
    soilPct: item.soilPct,
  })))
  return (
    <div className="stack">
      <h1>Curiosity Kit</h1>
      <p className="muted">{device ? device.name : 'No kit yet.'} {latest ? soilLabel(latest.soilPct) : ''}</p>
      <div className="row">
        <button className={`btn ${hours === 6 ? 'dark' : 'ghost'}`} type="button" onClick={() => setHours(6)}>Last 6 hours</button>
        <button className={`btn ${hours === 72 ? 'dark' : 'ghost'}`} type="button" onClick={() => setHours(72)}>Last 3 days</button>
      </div>
      <Chart title="Soil" data={chart} dataKey="soil" />
      <Chart title="Temperature" data={chart} dataKey="temperature" />
      <Chart title="Humidity" data={chart} dataKey="humidity" />
      <Chart title="Light" data={chart} dataKey="light" />
      <form className="card stack" onSubmit={(event) => {
        event.preventDefault()
        if (!app.me) return
        const result = askWhy(app.db, app.me.id, `Prediction: ${prediction}`, app.language)
        const withExplain = {
          ...result.db,
          curiosity: result.db.curiosity.map((item) => item.id === result.id ? { ...item, answer: `Measured the kit. Explain: ${explain}`, saved: true } : item),
        }
        app.applyDb(withExplain)
        setSaved('Saved in your Curiosity Notebook.')
      }}>
        <h2>Predict, measure, explain</h2>
        <label>I predict<textarea value={prediction} onChange={(event) => setPrediction(event.target.value)} /></label>
        <p className="muted">Look at the lines above. That is the measurement.</p>
        <label>I explain<textarea value={explain} onChange={(event) => setExplain(event.target.value)} /></label>
        <button className="btn primary" type="submit">Save in the notebook</button>
        {saved ? <p role="status">{saved}</p> : null}
      </form>
      <section className="card stack">
        <h2>Quiz from your kit</h2>
        <p className="muted">These questions use the numbers above. They are not written by AI.</p>
        {!quizOn ? <button className="btn ghost" type="button" onClick={() => setQuizOn(true)}>Start</button> : questions.map((question, index) => (
          <div key={question.prompt} className="stack">
            <p>{question.prompt}</p>
            {question.options.map((option) => (
              <button key={option} className={`btn ${picked[index] === option ? 'dark' : 'ghost'}`} type="button" onClick={() => setPicked({ ...picked, [index]: option })}>{option}</button>
            ))}
            {picked[index] ? <p>{picked[index] === question.answer ? 'Yes. That matches the kit.' : `The kit numbers say ${question.answer}.`}</p> : null}
          </div>
        ))}
      </section>
    </div>
  )
}

function Chart({ title, data, dataKey }: { title: string; data: { time: string; soil: number; temperature: number; humidity: number; light: number }[]; dataKey: 'soil' | 'temperature' | 'humidity' | 'light' }) {
  return (
    <section className="card" style={{ height: 220 }}>
      <h2>{title}</h2>
      <ResponsiveContainer width="100%" height={160}>
        <LineChart data={data}>
          <CartesianGrid stroke="#E3E9F3" />
          <XAxis dataKey="time" hide />
          <YAxis width={32} />
          <Tooltip />
          <Line type="monotone" dataKey={dataKey} stroke="#2B50E6" dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </section>
  )
}
