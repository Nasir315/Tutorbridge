import type { Bus, BusFactory, Role, Signal } from './bus'

/** One other person in the call. */
export interface Peer {
  id: string
  name: string
  role: Role
  stream: MediaStream
  mic: boolean
  cam: boolean
  connection: RTCPeerConnectionState
}

export interface MeshEvents {
  onPeers: (peers: Peer[]) => void
  onSignal: (signal: Signal) => void
}

interface PeerLink extends Peer {
  pc: RTCPeerConnection
  pendingIce: RTCIceCandidateInit[]
}

/**
 * A small "mesh" call: every browser connects straight to every other browser.
 * Good for a mentor and a small group. The browser with the smaller id always makes the offer,
 * so two browsers never offer to each other at once. Each call always has one audio and one video slot,
 * so turning the camera on or off only swaps the track and never needs a new offer.
 */
export class LiveMesh {
  private bus: Bus | null = null
  private peers = new Map<string, PeerLink>()
  private audio: MediaStreamTrack | null = null
  private video: MediaStreamTrack | null = null
  private closed = false
  private readonly selfId: string
  private readonly name: string
  private readonly role: Role
  private readonly iceServers: RTCIceServer[]
  private readonly events: MeshEvents
  private mic = false
  private cam = false
  private queue: Promise<void> = Promise.resolve()
  private stateTimer = 0

  constructor(options: { selfId: string; name: string; role: Role; iceServers: RTCIceServer[]; events: MeshEvents }) {
    this.selfId = options.selfId
    this.name = options.name
    this.role = options.role
    this.iceServers = options.iceServers
    this.events = options.events
  }

  async join(makeBus: BusFactory) {
    this.bus = await makeBus((signal) => {
      // Handle messages one at a time, in order.
      this.queue = this.queue.then(() => this.handle(signal)).catch(() => undefined)
    })
    if (this.closed) {
      this.bus.close()
      return
    }
    this.send({ type: 'hello', from: this.selfId, name: this.name, role: this.role })
    // Repeat mic and camera state now and then, so a missed message never leaves a wrong "Mic off".
    this.stateTimer = window.setInterval(() => this.sendState(), 20_000)
  }

  send(signal: Signal) {
    this.bus?.send(signal)
  }

  /** Swap the microphone or camera track on every connection. Pass null to stop sending. */
  async setTracks(audio: MediaStreamTrack | null, video: MediaStreamTrack | null) {
    this.audio = audio
    this.video = video
    this.mic = Boolean(audio?.enabled)
    this.cam = Boolean(video)
    await Promise.all([...this.peers.values()].map((peer) => this.attachTracks(peer.pc)))
    this.sendState()
  }

  setMicEnabled(enabled: boolean) {
    if (this.audio) this.audio.enabled = enabled
    this.mic = Boolean(this.audio) && enabled
    this.sendState()
  }

  leave() {
    if (this.closed) return
    this.closed = true
    window.clearInterval(this.stateTimer)
    this.send({ type: 'bye', from: this.selfId })
    for (const peer of this.peers.values()) peer.pc.close()
    this.peers.clear()
    this.bus?.close()
    this.bus = null
  }

  private sendState() {
    this.send({ type: 'state', from: this.selfId, mic: this.mic, cam: this.cam })
  }

  private emit() {
    this.events.onPeers([...this.peers.values()].map((peer) => ({ id: peer.id, name: peer.name, role: peer.role, stream: peer.stream, mic: peer.mic, cam: peer.cam, connection: peer.connection })))
  }

  private async attachTracks(pc: RTCPeerConnection) {
    for (const transceiver of pc.getTransceivers()) {
      const kind = transceiver.receiver.track?.kind
      if (transceiver.currentDirection === 'stopped') continue
      const track = kind === 'audio' ? this.audio : kind === 'video' ? this.video : null
      if (transceiver.sender.track !== track) await transceiver.sender.replaceTrack(track).catch(() => undefined)
    }
  }

  private makePeer(id: string, name: string, role: Role): PeerLink {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers })
    const peer: PeerLink = { id, name, role, pc, stream: new MediaStream(), pendingIce: [], mic: false, cam: false, connection: pc.connectionState }
    pc.onicecandidate = (event) => {
      if (event.candidate) this.send({ type: 'ice', from: this.selfId, to: id, candidate: event.candidate.toJSON() })
    }
    pc.ontrack = (event) => {
      if (!peer.stream.getTracks().includes(event.track)) peer.stream.addTrack(event.track)
      this.emit()
    }
    pc.onconnectionstatechange = () => {
      peer.connection = pc.connectionState
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.drop(id)
      else this.emit()
    }
    this.peers.set(id, peer)
    this.emit()
    return peer
  }

  private drop(id: string) {
    const peer = this.peers.get(id)
    if (!peer) return
    peer.pc.close()
    this.peers.delete(id)
    this.emit()
  }

  private async connect(id: string, name: string, role: Role) {
    if (this.peers.has(id)) return
    const peer = this.makePeer(id, name, role)
    if (this.selfId < id) {
      peer.pc.addTransceiver('audio', { direction: 'sendrecv' })
      peer.pc.addTransceiver('video', { direction: 'sendrecv' })
      await this.attachTracks(peer.pc)
      const offer = await peer.pc.createOffer()
      await peer.pc.setLocalDescription(offer)
      this.send({ type: 'offer', from: this.selfId, to: id, sdp: offer })
    }
    this.sendState()
  }

  private async flushIce(peer: PeerLink) {
    for (const candidate of peer.pendingIce.splice(0)) await peer.pc.addIceCandidate(candidate).catch(() => undefined)
  }

  private async handle(signal: Signal) {
    if (this.closed || signal.from === this.selfId) return
    if ('to' in signal && signal.to !== this.selfId) return
    switch (signal.type) {
      case 'hello':
        // Someone (re)joined: forget any old connection to them and say hello back.
        this.drop(signal.from)
        this.send({ type: 'welcome', from: this.selfId, to: signal.from, name: this.name, role: this.role })
        await this.connect(signal.from, signal.name, signal.role)
        break
      case 'welcome':
        await this.connect(signal.from, signal.name, signal.role)
        break
      case 'offer': {
        const peer = this.peers.get(signal.from) ?? this.makePeer(signal.from, 'Guest', 'student')
        await peer.pc.setRemoteDescription(signal.sdp)
        for (const transceiver of peer.pc.getTransceivers()) transceiver.direction = 'sendrecv'
        await this.attachTracks(peer.pc)
        const answer = await peer.pc.createAnswer()
        await peer.pc.setLocalDescription(answer)
        this.send({ type: 'answer', from: this.selfId, to: signal.from, sdp: answer })
        await this.flushIce(peer)
        this.sendState()
        break
      }
      case 'answer': {
        const peer = this.peers.get(signal.from)
        if (!peer || peer.pc.signalingState !== 'have-local-offer') return
        await peer.pc.setRemoteDescription(signal.sdp)
        await this.flushIce(peer)
        break
      }
      case 'ice': {
        const peer = this.peers.get(signal.from)
        if (!peer) return
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(signal.candidate).catch(() => undefined)
        else peer.pendingIce.push(signal.candidate)
        break
      }
      case 'state': {
        const peer = this.peers.get(signal.from)
        if (peer) {
          peer.mic = signal.mic
          peer.cam = signal.cam
          this.emit()
        }
        break
      }
      case 'bye':
        this.drop(signal.from)
        break
      default:
        this.events.onSignal(signal)
    }
  }
}
