import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { checkAnswer, type CheckResult } from '../../quiz/check'
import type { Question, Quiz } from '../../quiz/makeQuiz'

export interface QuizOutcome {
  title: string
  score: number
  total: number
  missedWords: string[]
}

interface Answer {
  given: string
  result: CheckResult
  usedChoices: boolean
}

type Phase = 'ask' | 'choices' | 'feedback' | 'done'

export function Blank({ question, filled }: { question: Question; filled?: boolean }) {
  return (
    <>
      {question.before}
      {filled ? (
        <mark className="mark">{question.answer}</mark>
      ) : (
        <span className="mx-1 inline-block min-w-[5.5em] border-b-[4px] border-ink align-baseline" aria-label="blank">
          &nbsp;
        </span>
      )}
      {question.after}
    </>
  )
}

function Progress({ index, total }: { index: number; total: number }) {
  const done = Math.round((index / total) * 100)
  return (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between">
        <p className="label">Question {index + 1} of {total}</p>
        <p className="label text-muted">{total - index - 1 === 0 ? 'Last one' : `${total - index - 1} left`}</p>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={index}
        aria-label="Quiz progress"
        className="h-4 overflow-hidden rounded-full border-[3px] border-ink bg-white"
      >
        <div className="h-full bg-sun" style={{ width: `${Math.max(done, 4)}%` }} />
      </div>
    </div>
  )
}

/** A bar fixed to the bottom on phones, and a normal row inside the card on laptops. */
function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="action-bar fixed inset-x-0 bottom-0 z-10 border-t-[3px] border-ink bg-paper p-3 lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
      <div className="mx-auto flex max-w-xl flex-col gap-3 lg:max-w-none">{children}</div>
    </div>
  )
}

export function QuizRunner({ quiz, onFinish, onNewPage, resultsNote }: { quiz: Quiz; onFinish?: (outcome: QuizOutcome) => void; onNewPage: () => void; resultsNote?: ReactNode }) {
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('ask')
  const [typed, setTyped] = useState('')
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [hint, setHint] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const total = quiz.questions.length
  const question = quiz.questions[index]

  useEffect(() => {
    if (phase === 'ask') inputRef.current?.focus()
    else headingRef.current?.focus()
  }, [phase, index])

  function finishAnswer(given: string, result: CheckResult, usedChoices: boolean) {
    setAnswers((current) => ({ ...current, [question.id]: { given, result, usedChoices } }))
    setPhase('feedback')
  }

  function check(event?: FormEvent) {
    event?.preventDefault()
    if (!typed.trim()) return
    const result = checkAnswer(typed, question.answer)
    if (result !== 'wrong' || phase === 'choices') {
      finishAnswer(typed.trim(), result, phase === 'choices')
      return
    }
    setHint('Not quite. Try once more, or pick one of these words.')
    setPhase('choices')
  }

  function notSure() {
    if (phase === 'ask') {
      setHint('No problem. Pick one of these words from your page.')
      setPhase('choices')
    } else {
      finishAnswer('', 'wrong', true)
    }
  }

  function next() {
    if (index + 1 >= total) {
      const all = { ...answers }
      const score = quiz.questions.filter((item) => all[item.id] && all[item.id].result !== 'wrong').length
      const missedWords = quiz.questions.filter((item) => !all[item.id] || all[item.id].result === 'wrong').map((item) => item.answer.toLowerCase())
      onFinish?.({ title: quiz.title, score, total, missedWords })
      setPhase('done')
      return
    }
    setIndex(index + 1)
    setTyped('')
    setHint('')
    setPhase('ask')
  }

  function restart() {
    setIndex(0)
    setTyped('')
    setHint('')
    setAnswers({})
    setPhase('ask')
  }

  if (phase === 'done') return <Results quiz={quiz} answers={answers} onRestart={restart} onNewPage={onNewPage} note={resultsNote} />

  const answer = answers[question.id]

  if (phase === 'feedback' && answer) {
    const right = answer.result !== 'wrong'
    return (
      <div>
        <Progress index={index} total={total} />
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="box p-5 lg:order-2 lg:p-8" aria-live="polite">
            <p className={`label mb-3 inline-block rounded border-2 border-ink px-2 py-1 ${right ? 'bg-sun' : 'bg-ember text-white'}`}>
              {right ? '✓ Correct' : '✗ Not this time'}
            </p>
            <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-extrabold outline-none lg:text-4xl">
              Here&apos;s the answer
            </h1>
            <p className="mt-4 text-4xl font-extrabold break-words">{question.answer.toLowerCase()}</p>
            {answer.result === 'close' && <p className="mt-3 font-semibold">So close! You wrote “{answer.given}”. Check the spelling.</p>}
            {!right && answer.given && <p className="mt-3 font-semibold">You wrote “{answer.given}”.</p>}
            {!right && !answer.given && <p className="mt-3 font-semibold">That&apos;s okay. Now you know this word.</p>}
            {right && answer.usedChoices && <p className="mt-3 font-semibold">You found it with the choices. Nice!</p>}
            <div className="hidden lg:block">
              <ActionBar>
                <button type="button" className="btn btn-primary w-full" onClick={next}>
                  {index + 1 >= total ? 'See my score' : 'Next question'}
                </button>
              </ActionBar>
            </div>
          </section>
          <section className="box p-5 lg:order-1 lg:p-8">
            <p className="label mb-3">Evidence from the passage</p>
            <blockquote className="border-l-[6px] border-sun pl-4 text-xl leading-relaxed lg:text-2xl">
              <Blank question={question} filled />
            </blockquote>
            <p className="mt-4 text-sm font-semibold text-muted">From: {quiz.title}</p>
            {question.why && <p className="mt-1 text-sm font-medium text-muted" data-testid="why-word">Why this word? {question.why}.</p>}
          </section>
        </div>
        <div className="lg:hidden">
          <ActionBar>
            <button type="button" className="btn btn-primary w-full" onClick={next}>
              {index + 1 >= total ? 'See my score' : 'Next question'}
            </button>
          </ActionBar>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={check}>
      <Progress index={index} total={total} />
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section className="box p-5 lg:p-8">
          <p className="label mb-3">Fill in the blank</p>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl leading-snug font-bold outline-none lg:text-3xl lg:leading-snug">
            <Blank question={question} />
          </h1>
          <p className="mt-5 text-sm font-semibold text-muted">
            The missing word has {question.answer.length} {/^\d+$/.test(question.answer) ? 'digits' : 'letters'}.
          </p>
        </section>
        <section className="box p-5 lg:p-8">
          <label htmlFor="answer" className="label mb-2 block">Your answer</label>
          <input
            ref={inputRef}
            id="answer"
            className="field text-xl"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Type the missing word"
          />
          {hint && <p className="mt-3 rounded-md border-2 border-ink bg-sun-soft p-2 font-semibold" role="status">{hint}</p>}
          {phase === 'choices' && (
            <div className="mt-4 grid grid-cols-2 gap-3" role="group" aria-label="Choices">
              {question.choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className="btn btn-small min-h-[56px] break-all"
                  onClick={() => finishAnswer(choice, checkAnswer(choice, question.answer), true)}
                >
                  {choice}
                </button>
              ))}
            </div>
          )}
          <ActionBar>
            <button type="submit" className="btn btn-primary w-full" disabled={!typed.trim()}>
              Check
            </button>
            <button type="button" className="btn w-full" onClick={notSure}>
              {phase === 'ask' ? "I'm not sure" : 'Show me the answer'}
            </button>
          </ActionBar>
        </section>
      </div>
    </form>
  )
}

function Results({ quiz, answers, onRestart, onNewPage, note }: { quiz: Quiz; answers: Record<string, Answer>; onRestart: () => void; onNewPage: () => void; note?: ReactNode }) {
  const score = quiz.questions.filter((item) => answers[item.id] && answers[item.id].result !== 'wrong').length
  const missed = quiz.questions.filter((item) => !answers[item.id] || answers[item.id].result === 'wrong')
  const message = score === quiz.questions.length ? 'Every one right. Great work!' : score >= quiz.questions.length / 2 ? 'Good work. Practise the words you missed.' : 'Good try. Read the page again and have another go.'
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
      <section className="box p-6 lg:p-8">
        <p className="label mb-2">Your score</p>
        <h1 className="text-5xl font-extrabold lg:text-6xl">
          {score} of {quiz.questions.length} correct
        </h1>
        <p className="mt-4 text-lg font-semibold">{message}</p>
        {missed.length > 0 && (
          <div className="mt-5">
            <p className="label mb-2">Words to practise</p>
            <div className="flex flex-wrap gap-2">
              {missed.map((item) => <span key={item.id} className="chip">{item.answer.toLowerCase()}</span>)}
            </div>
          </div>
        )}
        <div className="mt-6 flex flex-col gap-3">
          <button type="button" className="btn btn-primary" onClick={onRestart}>Try this quiz again</button>
          <button type="button" className="btn" onClick={onNewPage}>Use a new page</button>
        </div>
        {note && <div className="mt-5">{note}</div>}
      </section>
      <section className="box p-6 lg:p-8">
        <p className="label mb-3">Each question</p>
        <ol className="flex flex-col gap-3">
          {quiz.questions.map((item, position) => {
            const right = answers[item.id] && answers[item.id].result !== 'wrong'
            return (
              <li key={item.id} className="flex gap-3 rounded-md border-2 border-ink p-3">
                <span
                  aria-hidden
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded border-2 border-ink font-extrabold ${right ? 'bg-sun' : 'bg-ember text-white'}`}
                >
                  {right ? '✓' : '✗'}
                </span>
                <div>
                  <p className="text-sm font-bold">
                    {position + 1}. {right ? 'Right' : 'Missed'}
                    <span className="sr-only">: </span>
                  </p>
                  <p className="leading-snug"><Blank question={item} filled /></p>
                </div>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
