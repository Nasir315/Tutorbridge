import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/Layout'
import type { BusFactory, Role, Signal } from './bus'
import { LiveMesh, type Peer } from './mesh'

export interface EndSummary {
  saved: boolean
  minutes: number
  attendees: number
  note: string
}

export interface LiveRoomProps {
  roomId: string
  title: string
  me: { id: string; name: string; role: Role }
  mentorId: string
  makeBus: BusFactory
  iceServers: RTCIceServer[]
  link: string
  backTo: string
  /** Trusted names for the people in this class. Anyone else's own name is ignored. */
  names?: Map<string, string>
  demo?: boolean
  /** Students: counts attendance. Called on join and about once a minute. */
  heartbeat?: () => Promise<void>
  /** Mentor: ends the class for everyone and saves the session. */
  endClass?: () => Promise<EndSummary>
  /** Checks with the server that the class really ended before leaving. */
  isEnded?: () => Promise<boolean>
  onPeers?: (peers: Peer[]) => void
}

type Phase = 'lobby' | 'live' | 'ended'

function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

function useElapsed(running: boolean): string {
  const [start] = useState(() => Date.now())
  const [now, setNow] = useState(start)
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running])
  const seconds = Math.max(0, Math.floor((now - start) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function Video({ stream, muted, mirrored }: { stream: MediaStream | null; muted?: boolean; mirrored?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} autoPlay playsInline muted={muted} className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''}`} />
}

function Tile({ name, role, stream, cam, mic, self, connection, onMute, wide }: {
  name: string; role: Role; stream: MediaStream | null; cam: boolean; mic: boolean; self?: boolean; connection?: string; onMute?: () => void; wide?: boolean
}) {
  const connecting = !self && connection !== 'connected'
  return (
    <figure className={`box relative m-0 overflow-hidden bg-ink ${wide ? 'aspect-video' : 'aspect-[3/4] lg:aspect-video'}`} data-testid={self ? 'tile-self' : 'tile-peer'} data-connection={connection ?? 'self'}>
      <Video stream={stream} muted={self} mirrored={self} />
      {!cam && (
        <div className="absolute inset-0 grid place-items-center bg-sun-soft">
          <span className="grid h-16 w-16 place-items-center rounded-full border-[3px] border-ink bg-sun text-2xl font-extrabold lg:h-20 lg:w-20 lg:text-3xl">{initials(name)}</span>
        </div>
      )}
      <figcaption className="absolute right-2 bottom-2 left-2 flex flex-wrap items-center gap-1.5">
        <span className="rounded-md border-2 border-ink bg-white px-2 py-0.5 text-sm font-extrabold">{self ? `${name} (you)` : name}</span>
        {role === 'mentor' && <span className="rounded-md border-2 border-ink bg-sun px-2 py-0.5 text-xs font-extrabold uppercase">Mentor</span>}
        {!mic && <span className="rounded-md border-2 border-ink bg-ember-soft px-2 py-0.5 text-xs font-extrabold">Mic off</span>}
        {connecting && <span className="rounded-md border-2 border-ink bg-white px-2 py-0.5 text-xs font-extrabold">Connecting…</span>}
      </figcaption>
      {onMute && mic && (
        <button type="button" className="btn btn-small absolute top-2 right-2 bg-white" onClick={onMute} aria-label={`Mute ${name}`}>Mute</button>
      )}
    </figure>
  )
}

export function LiveRoom(props: LiveRoomProps) {
  const { me, mentorId, names } = props
  const isMentor = me.role === 'mentor'
  const [phase, setPhase] = useState<Phase>('lobby')
  const [peers, setPeers] = useState<Peer[]>([])
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(isMentor)
  const [board, setBoard] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<EndSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const mesh = useRef<LiveMesh | null>(null)
  const boardRef = useRef('')
  const elapsed = useElapsed(phase === 'live')
  const [slowIds, setSlowIds] = useState<string[]>([])
  const onPeersRef = useRef(props.onPeers)
  useEffect(() => { onPeersRef.current = props.onPeers }, [props.onPeers])

  const nameOf = useCallback((peer: Peer) => names?.get(peer.id) ?? (names ? 'Unknown' : peer.name), [names])
  const roleOf = useCallback((peer: Peer): Role => (peer.id === mentorId ? 'mentor' : 'student'), [mentorId])
  const visiblePeers = useMemo(() => peers.filter((peer) => !names || names.has(peer.id)), [peers, names])

  const stopLocal = useCallback(() => {
    setLocal((current) => {
      current?.getTracks().forEach((track) => track.stop())
      return null
    })
  }, [])

  // Lobby preview: the mentor's camera starts on; a student's camera starts off.
  useEffect(() => {
    if (phase !== 'lobby') return
    let cancelled = false
    navigator.mediaDevices?.getUserMedia({ audio: true, video: isMentor })
      .then((stream) => {
        if (cancelled) return stream.getTracks().forEach((track) => track.stop())
        setLocal(stream)
      })
      .catch(() => {
        if (!cancelled) setError('We could not use your microphone or camera. You can still join and listen.')
        setCamOn(false)
        setMicOn(false)
      })
    return () => { cancelled = true }
  }, [phase, isMentor])

  useEffect(() => () => {
    mesh.current?.leave()
    stopLocal()
  }, [stopLocal])

  const handleSignal = useCallback(async (signal: Signal) => {
    if (signal.from !== mentorId) return // Only the mentor can control the class.
    if (signal.type === 'board') {
      setBoard(signal.text.slice(0, 2000))
    } else if (signal.type === 'mute' && signal.to === me.id) {
      mesh.current?.setMicEnabled(false)
      setMicOn(false)
      setNotice('Your mentor turned your microphone off. Turn it on when you want to speak.')
    } else if (signal.type === 'end') {
      if (props.isEnded && !(await props.isEnded())) return
      mesh.current?.leave()
      stopLocal()
      setPhase('ended')
    }
  }, [mentorId, me.id, props, stopLocal])

  async function join() {
    setError('')
    const live = new LiveMesh({
      selfId: me.id,
      name: me.name,
      role: me.role,
      iceServers: props.iceServers,
      events: {
        onPeers: (next) => {
          setPeers(next)
          onPeersRef.current?.(next)
          // Late joiners get the mentor's board straight away.
          if (isMentor && boardRef.current) live.send({ type: 'board', from: me.id, text: boardRef.current })
        },
        onSignal: (signal) => void handleSignal(signal),
      },
    })
    mesh.current = live
    const audio = local?.getAudioTracks()[0] ?? null
    if (audio) audio.enabled = micOn
    await live.setTracks(audio, camOn ? local?.getVideoTracks()[0] ?? null : null)
    live.setMicEnabled(micOn)
    try {
      await live.join(props.makeBus)
    } catch {
      setError('Could not connect to the live class. Check your internet and try again.')
      return
    }
    setPhase('live')
  }

  // Attendance: students check in when they join and about once a minute.
  useEffect(() => {
    if (phase !== 'live' || !props.heartbeat) return
    const beat = () => props.heartbeat?.().catch(() => setError('This live class is not open for your account.'))
    void beat()
    const timer = window.setInterval(beat, 60_000)
    return () => window.clearInterval(timer)
  }, [phase, props])

  // If someone is still "Connecting…" after 15 seconds, say why it might be.
  const waitingIds = peers.filter((peer) => peer.connection !== 'connected').map((peer) => peer.id).join(',')
  useEffect(() => {
    if (!waitingIds) return
    const timer = window.setTimeout(() => setSlowIds(waitingIds.split(',')), 15_000)
    return () => window.clearTimeout(timer)
  }, [waitingIds])

  // Say goodbye if the tab closes.
  useEffect(() => {
    if (phase !== 'live') return
    const bye = () => mesh.current?.leave()
    window.addEventListener('pagehide', bye)
    return () => window.removeEventListener('pagehide', bye)
  }, [phase])

  function toggleMic() {
    const next = !micOn
    setMicOn(next)
    if (local?.getAudioTracks()[0]) local.getAudioTracks()[0].enabled = next
    mesh.current?.setMicEnabled(next)
    if (next) setNotice('')
  }

  async function toggleCam() {
    const audio = local?.getAudioTracks()[0] ?? null
    if (camOn) {
      local?.getVideoTracks().forEach((track) => { track.stop(); local.removeTrack(track) })
      setCamOn(false)
      await mesh.current?.setTracks(audio, null)
      mesh.current?.setMicEnabled(micOn)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      const video = stream.getVideoTracks()[0]
      const next = new MediaStream([...(audio ? [audio] : []), video])
      setLocal(next)
      setCamOn(true)
      await mesh.current?.setTracks(audio, video)
      mesh.current?.setMicEnabled(micOn)
    } catch {
      setError('We could not turn on your camera.')
    }
  }

  function writeBoard(text: string) {
    const clean = text.slice(0, 2000)
    setBoard(clean)
    boardRef.current = clean
    mesh.current?.send({ type: 'board', from: me.id, text: clean })
  }

  async function end() {
    if (!props.endClass || !window.confirm('End the live class for everyone?')) return
    setBusy(true)
    try {
      const result = await props.endClass()
      mesh.current?.send({ type: 'end', from: me.id })
      mesh.current?.leave()
      stopLocal()
      setSummary(result)
      setPhase('ended')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not end the class.')
    } finally {
      setBusy(false)
    }
  }

  function leave() {
    mesh.current?.leave()
    stopLocal()
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(props.link)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const header = (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="label mb-1 flex items-center gap-2">
          {phase === 'live' && <span className="inline-block h-3 w-3 rounded-full border-2 border-ink bg-ember" aria-hidden />}
          {phase === 'live' ? `Live class · ${elapsed}` : phase === 'ended' ? 'Live class ended' : 'Live class'}
          {props.demo && <span className="rounded-md border-2 border-ink bg-sun px-1.5">Demo</span>}
        </p>
        <h1 className="text-3xl font-extrabold lg:text-4xl">{props.title}</h1>
      </div>
      <p className="text-sm font-bold">Not recorded · Only this class can join</p>
    </div>
  )

  if (phase === 'ended') {
    return (
      <div>
        {header}
        <section className="box max-w-xl p-5 lg:p-7">
          <h2 className="text-2xl font-extrabold">{isMentor ? 'You ended the class' : 'The class has ended'}</h2>
          {isMentor && summary && (
            <div className="mt-3 flex flex-col gap-2">
              {summary.saved ? (
                <p className="text-lg font-bold">
                  Saved <span className="mark">{summary.minutes} min</span> with {summary.attendees} {summary.attendees === 1 ? 'student' : 'students'} as a{' '}
                  <span className="chip">Verified live class</span>
                </p>
              ) : (
                <p className="text-lg font-bold">No hours were saved.</p>
              )}
              <p className="font-medium">{summary.note}</p>
            </div>
          )}
          {!isMentor && <p className="mt-2 text-lg font-medium">Thank you for coming. Your mentor has your attendance.</p>}
          <Link to={props.backTo} className="btn btn-primary mt-5 w-full">Back to Classes</Link>
        </section>
      </div>
    )
  }

  if (phase === 'lobby') {
    return (
      <div>
        {header}
        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Tile wide name={me.name} role={me.role} stream={local} cam={camOn && Boolean(local?.getVideoTracks().length)} mic={micOn && Boolean(local?.getAudioTracks().length)} self />
          <section className="box p-5 lg:p-6">
            <h2 className="text-2xl font-extrabold">Ready to join?</h2>
            <ul className="mt-3 flex flex-col gap-2 font-medium">
              <li>✓ Only students in this class and their mentor can join.</li>
              <li>✓ Nothing is recorded.</li>
              <li>✓ {isMentor ? 'Your camera starts on. Students’ cameras start off.' : 'Your camera starts off. Your mentor sees your name.'}</li>
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" className={`btn btn-small ${micOn ? '' : 'bg-ember-soft'}`} onClick={() => setMicOn(!micOn)} aria-pressed={micOn}>{micOn ? 'Mic on' : 'Mic off'}</button>
              <button type="button" className={`btn btn-small ${camOn ? '' : 'bg-ember-soft'}`} onClick={async () => {
                if (camOn) { local?.getVideoTracks().forEach((track) => { track.stop(); local.removeTrack(track) }); setCamOn(false); return }
                try {
                  const stream = await navigator.mediaDevices.getUserMedia({ video: true })
                  setLocal(new MediaStream([...(local?.getAudioTracks() ?? []), ...stream.getVideoTracks()]))
                  setCamOn(true)
                } catch { setError('We could not turn on your camera.') }
              }} aria-pressed={camOn}>{camOn ? 'Camera on' : 'Camera off'}</button>
            </div>
            {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
            <button type="button" className="btn btn-primary mt-4 w-full" onClick={join}>Join live class</button>
            <Link to={props.backTo} className="mt-3 block text-center text-sm font-extrabold underline">Not now</Link>
          </section>
        </div>
      </div>
    )
  }

  const studentsHere = visiblePeers.filter((peer) => roleOf(peer) === 'student')
  const stuck = visiblePeers.filter((peer) => peer.connection !== 'connected' && slowIds.includes(peer.id))
  return (
    <div>
      {header}
      {notice && <div className="mb-4"><Notice>{notice}</Notice></div>}
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
      {stuck.length > 0 && (
        <div className="mb-4">
          <Notice>Still connecting to {stuck.map(nameOf).join(', ')}. Some school or office networks block video calls. Try another network, like a phone hotspot. The board still works.</Notice>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-4">
          <div className={`grid gap-3 ${visiblePeers.length ? 'grid-cols-2' : 'grid-cols-1'} lg:gap-4`}>
            {visiblePeers.map((peer) => (
              <Tile
                key={peer.id}
                name={nameOf(peer)}
                role={roleOf(peer)}
                stream={peer.stream}
                cam={peer.cam}
                mic={peer.mic}
                connection={peer.connection}
                onMute={isMentor && roleOf(peer) === 'student' ? () => mesh.current?.send({ type: 'mute', from: me.id, to: peer.id }) : undefined}
              />
            ))}
            <Tile name={me.name} role={me.role} stream={local} cam={camOn} mic={micOn && Boolean(local?.getAudioTracks().length)} self />
          </div>
          {visiblePeers.length === 0 && (
            <p className="box-flat bg-sun-soft p-3 font-bold">{isMentor ? 'Waiting for students to join…' : 'Waiting for your mentor…'}</p>
          )}
          <div className="action-bar fixed right-0 bottom-0 left-0 z-10 grid grid-cols-3 gap-2 border-t-[3px] border-ink bg-paper p-3 lg:static lg:border-0 lg:bg-transparent lg:p-0">
            <button type="button" className={`btn btn-small ${micOn ? '' : 'bg-ember-soft'}`} onClick={toggleMic} aria-pressed={micOn}>{micOn ? 'Mic on' : 'Mic off'}</button>
            <button type="button" className={`btn btn-small ${camOn ? '' : 'bg-ember-soft'}`} onClick={toggleCam} aria-pressed={camOn}>{camOn ? 'Camera on' : 'Camera off'}</button>
            {isMentor ? (
              <button type="button" className="btn btn-small btn-dark" onClick={end} disabled={busy}>{busy ? 'Ending…' : 'End class'}</button>
            ) : (
              <Link to={props.backTo} className="btn btn-small btn-dark" onClick={leave}>Leave</Link>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <section className="box p-5">
            <h2 className="text-xl font-extrabold">Board</h2>
            {isMentor ? (
              <>
                <label htmlFor="live-board" className="mt-1 block text-sm font-semibold text-muted">Everyone in the class sees what you write here.</label>
                <textarea id="live-board" className="field mt-2 min-h-36 font-semibold" value={board} maxLength={2000} onChange={(event) => writeBoard(event.target.value)} placeholder="e.g. Today: photosynthesis. New words: chlorophyll, stomata" />
              </>
            ) : (
              <p className="mt-2 min-h-24 rounded-md border-2 border-ink bg-sun-soft p-3 text-lg font-bold whitespace-pre-wrap" data-testid="board-view">
                {board || 'Your mentor has not written anything yet.'}
              </p>
            )}
          </section>
          <section className="box p-5">
            <h2 className="text-xl font-extrabold">In this class</h2>
            <p className="mt-1 font-semibold">{isMentor ? `${studentsHere.length} ${studentsHere.length === 1 ? 'student' : 'students'} here` : `${visiblePeers.length + 1} here`}</p>
            {isMentor && <p className="mt-1 text-sm text-muted">When you end the class, the minutes and who came are saved as a verified live class.</p>}
            {!isMentor && <p className="mt-1 text-sm text-muted">Your attendance is counted while you are here.</p>}
            <div className="mt-3">
              <p className="label mb-1">Live class link</p>
              <div className="flex gap-2">
                <input readOnly className="field min-w-0 text-sm" value={props.link} aria-label="Live class link" onFocus={(event) => event.target.select()} />
                <button type="button" className="btn btn-small shrink-0" onClick={copyLink}>{copied ? 'Copied' : 'Copy'}</button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
