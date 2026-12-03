import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
import { CODE_RULE } from '../features/classes/types'
import { PIN_RULE, USERNAME_RULE } from '../features/mentor/types'
import { joinWithCode } from '../lib/backend'
import { supabaseReady } from '../lib/supabase'

/** A student makes their own account with a Class code from their school teacher. No email or phone. */
export function JoinWithCodePage() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [classLevel, setClassLevel] = useState(7)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!CODE_RULE.test(code.trim().toUpperCase())) return setError('The class code has 6 letters and numbers.')
    if (!displayName.trim()) return setError('Write your first name.')
    if (!USERNAME_RULE.test(username.trim().toLowerCase())) return setError('Username: 3 to 16 small letters or numbers, starting with a letter.')
    if (!PIN_RULE.test(pin)) return setError('Choose a PIN of 6 numbers.')
    setBusy(true)
    try {
      await joinWithCode({ code, displayName, username, classLevel, pin })
      navigate('/classes')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not make your account.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page wide={false} right={<Link to="/login" className="btn btn-small">Log in</Link>}>
      <h1 className="text-4xl font-extrabold">Join with a class code</h1>
      <p className="mt-2 text-lg font-medium">Your teacher gave you a code. Use it to make your account and join the class.</p>
      {!supabaseReady && (
        <div className="mt-4">
          <Notice>Accounts are not switched on for this copy of TutorBridge yet. <Link className="underline" to="/demo/student/classes">Try Classes in the demo</Link>.</Notice>
        </div>
      )}
      <form className="box mt-6 flex flex-col gap-3 p-5 lg:p-7" onSubmit={submit}>
        <label className="label" htmlFor="jc-code">Class code</label>
        <input id="jc-code" className="field font-mono text-xl font-bold tracking-[0.2em] uppercase" value={code} maxLength={6} autoCapitalize="characters" autoComplete="off" onChange={(event) => setCode(event.target.value)} />
        <label className="label" htmlFor="jc-name">First name</label>
        <input id="jc-name" className="field" value={displayName} maxLength={40} autoComplete="off" onChange={(event) => setDisplayName(event.target.value)} />
        <label className="label" htmlFor="jc-user">Choose a username</label>
        <input id="jc-user" className="field" value={username} maxLength={16} autoCapitalize="off" autoComplete="username" placeholder="e.g. nasir7" onChange={(event) => setUsername(event.target.value)} />
        <label className="label" htmlFor="jc-class">Class</label>
        <select id="jc-class" className="field" value={classLevel} onChange={(event) => setClassLevel(Number(event.target.value))}>
          {[6, 7, 8, 9, 10].map((level) => <option key={level} value={level}>Class {level}</option>)}
        </select>
        <label className="label" htmlFor="jc-pin">Choose a 6-digit PIN</label>
        <input id="jc-pin" className="field font-mono tracking-widest" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))} />
        <p className="text-sm font-semibold text-muted">Write your username and PIN on paper. Do not share your PIN. No email or phone number is needed.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" className="btn btn-primary mt-1" disabled={!supabaseReady || busy}>{busy ? 'Making your account…' : 'Make my account'}</button>
      </form>
    </Page>
  )
}
