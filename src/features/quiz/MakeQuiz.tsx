import { useRef, useState } from 'react'
import { Notice } from '../../components/Layout'
import { SAMPLE_PAGES } from '../../data/samples'
import { readPhoto, type OcrStage } from '../../lib/ocr'
import type { Quiz } from '../../quiz/makeQuiz'

type Step = 'pick' | 'reading' | 'review'

export function MakeQuiz({ onReady }: { onReady: (quiz: Quiz) => void }) {
  const [step, setStep] = useState<Step>('pick')
  const [text, setText] = useState('')
  const [fromPhoto, setFromPhoto] = useState(false)
  const [progress, setProgress] = useState<{ stage: OcrStage; value: number }>({ stage: 'preparing', value: 0 })
  const [error, setError] = useState('')
  const [building, setBuilding] = useState(false)
  const cameraInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError('')
    setStep('reading')
    setFromPhoto(true)
    try {
      const result = await readPhoto(file, (stage, value) => setProgress({ stage, value }))
      const words = result.text.trim()
      setText(words)
      setStep('review')
      if (words.split(/\s+/).filter(Boolean).length < 15) setError('We could only read a few words. Try a clearer photo in good light, or type the text.')
      else if (result.confidence < 60) setError('Some words may be wrong. Please check the text below and fix any mistakes.')
    } catch {
      setError('Sorry, we could not read that photo. Try another photo, or paste the text instead.')
      setStep('pick')
    } finally {
      if (cameraInput.current) cameraInput.current.value = ''
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function build() {
    setError('')
    setBuilding(true)
    try {
      // The word-ranking model and its word list load only when needed, to keep the first page fast.
      const { makeQuiz } = await import('../../quiz/makeQuiz')
      const quiz = makeQuiz(text)
      if (quiz.questions.length < 1) {
        setError('We could not find a key word to hide. Add a few full sentences from the page.')
        return
      }
      onReady(quiz)
    } catch {
      setError('Sorry, something went wrong. Check your internet and try again.')
    } finally {
      setBuilding(false)
    }
  }

  if (step === 'reading') {
    const percent = Math.round(progress.value * 100)
    const stages: { key: OcrStage; label: string }[] = [
      { key: 'preparing', label: 'Straightening and brightening the photo' },
      { key: 'loading', label: 'Getting the word reader ready' },
      { key: 'reading', label: 'Reading the words' },
    ]
    const current = stages.findIndex((item) => item.key === progress.stage)
    const overall = progress.stage === 'preparing' ? 5 : progress.stage === 'loading' ? 10 + Math.round(progress.value * 15) : 25 + Math.round(progress.value * 75)
    return (
      <section className="box mx-auto max-w-xl p-6" aria-live="polite">
        <p className="label mb-2">Step 2 of 3</p>
        <h1 className="text-3xl font-extrabold">Reading your page…</h1>
        <p className="mt-2 font-semibold">This happens on your phone. Your photo is not sent anywhere.</p>
        <div className="mt-5 h-6 overflow-hidden rounded-full border-[3px] border-ink bg-white" role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={overall}>
          <div className="h-full bg-sun transition-[width]" style={{ width: `${Math.max(overall, 5)}%` }} />
        </div>
        <ol className="mt-4 flex flex-col gap-1 font-semibold">
          {stages.map((item, index) => (
            <li key={item.key} className={index > current ? 'text-muted' : ''}>
              {index < current ? '✓' : index === current ? '→' : '·'} {item.label}{index === current && item.key === 'reading' ? ` (${percent}%)` : ''}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm font-semibold text-muted">The first photo takes longer while the reader loads.</p>
      </section>
    )
  }

  if (step === 'review') {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="box p-5 lg:p-8">
          <p className="label mb-2">Step 3 of 3</p>
          <h1 className="text-3xl font-extrabold">Check the words</h1>
          <p className="mt-2 font-semibold">{fromPhoto ? 'This is what we read from your photo. Fix any mistakes.' : 'Fix any mistakes before you start.'}</p>
          <label htmlFor="page-text" className="label mt-5 mb-2 block">Text from your page</label>
          <textarea id="page-text" className="field min-h-72 leading-relaxed" value={text} onChange={(event) => setText(event.target.value)} />
        </section>
        <section className="box flex flex-col gap-4 p-5 lg:p-8">
          <p className="text-lg font-semibold">We rank every word and hide the most important one in some sentences. You fill in the blanks.</p>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="button" className="btn btn-primary w-full" onClick={build} disabled={building || !text.trim()}>{building ? 'Making your quiz…' : 'Make my quiz'}</button>
          <button type="button" className="btn w-full" onClick={() => { setStep('pick'); setText(''); setError('') }}>Start again</button>
          {fromPhoto && <p className="text-sm font-semibold text-muted">Your photo has already been thrown away. Only this text is used.</p>}
        </section>
      </div>
    )
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
      <section className="box p-5 lg:p-8">
        <p className="label mb-2">Step 1 of 3</p>
        <h1 className="text-3xl font-extrabold lg:text-4xl">Add a page from your textbook</h1>
        <p className="mt-2 text-lg font-semibold">Take a clear photo of one page, in English. Hold the phone straight, in good light.</p>
        {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
        <div className="mt-6 flex flex-col gap-3">
          <button type="button" className="btn btn-primary w-full" onClick={() => cameraInput.current?.click()}>Take a photo</button>
          <button type="button" className="btn w-full" onClick={() => fileInput.current?.click()}>Upload a photo</button>
          <button type="button" className="btn w-full" onClick={() => { setFromPhoto(false); setText(''); setError(''); setStep('review') }}>Type or paste the text</button>
        </div>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(event) => handleFile(event.target.files?.[0])} />
        <input ref={fileInput} type="file" accept="image/*" className="sr-only" data-testid="photo-input" tabIndex={-1} aria-hidden onChange={(event) => handleFile(event.target.files?.[0])} />
      </section>
      <section className="box p-5 lg:p-8">
        <p className="label mb-2">No textbook with you?</p>
        <h2 className="text-2xl font-extrabold">Use a sample page</h2>
        <ul className="mt-4 flex flex-col gap-3">
          {SAMPLE_PAGES.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                className="btn w-full justify-between text-left"
                onClick={() => { setFromPhoto(false); setText(page.text); setError(''); setStep('review') }}
              >
                <span>{page.text.split('\n')[0]}</span>
                <span className="text-sm font-semibold">{page.subject} · {page.classLevel}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
