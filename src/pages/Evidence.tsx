import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '../state/Store.tsx'

export function EvidencePage() {
  const app = useApp()
  const rows = app.db.assessments.map((item) => {
    const person = app.db.profiles.find((profile) => profile.id === item.studentId)
    return {
      research_code: person?.researchCode ?? 'unknown',
      chapter: item.chapter,
      kind: item.kind,
      score: item.score,
      minutes: item.minutes ?? '',
      taken_at: item.takenAt,
    }
  })
  const chapters = [...new Set(rows.map((row) => row.chapter))]
  const chart = chapters.map((chapter) => ({
    chapter,
    pre: average(rows.filter((row) => row.chapter === chapter && row.kind === 'pre').map((row) => row.score)),
    post: average(rows.filter((row) => row.chapter === chapter && row.kind === 'post').map((row) => row.score)),
  }))
  return (
    <div className="stack">
      <h1>Evidence</h1>
      <p className="muted">Anonymous codes only. Names are not in this table or the file.</p>
      <div className="card" style={{ width: '100%', height: 280 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart}>
            <CartesianGrid stroke="#E3E9F3" />
            <XAxis dataKey="chapter" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="pre" fill="#6B7690" name="Before" />
            <Bar dataKey="post" fill="#2B50E6" name="After" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <button className="btn primary" type="button" onClick={() => downloadCsv(rows)}>Download CSV</button>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table>
          <thead><tr>{Object.keys(rows[0] ?? { research_code: '' }).map((key) => <th key={key}>{key}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>{Object.values(row).map((value, cell) => <td key={cell}>{String(value)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function average(values: number[]): number {
  if (!values.length) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function downloadCsv(rows: Record<string, string | number>[]) {
  if (!rows.length) return
  const header = Object.keys(rows[0]!)
  const body = [header.join(','), ...rows.map((row) => header.map((key) => JSON.stringify(row[key] ?? '')).join(','))].join('\n')
  const blob = new Blob([body], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'tutorbridge-evidence.csv'
  link.click()
  URL.revokeObjectURL(url)
}
