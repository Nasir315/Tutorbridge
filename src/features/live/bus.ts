/**
 * The "bus" carries the short set-up messages that let two browsers start a video call (WebRTC signalling),
 * plus the mentor's board text and controls. Video and voice go straight between the browsers, not through the bus.
 */
export type Role = 'mentor' | 'student'

export type Signal =
  | { type: 'hello'; from: string; name: string; role: Role }
  | { type: 'welcome'; from: string; to: string; name: string; role: Role }
  | { type: 'offer' | 'answer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: 'state'; from: string; mic: boolean; cam: boolean }
  | { type: 'board'; from: string; text: string }
  | { type: 'mute'; from: string; to: string }
  | { type: 'end'; from: string }
  | { type: 'bye'; from: string }

export interface Bus {
  send: (signal: Signal) => void
  close: () => void
}

export type BusFactory = (onSignal: (signal: Signal) => void) => Promise<Bus>

/** Demo: tabs of the same browser talk through BroadcastChannel. Nothing leaves the computer. */
export function broadcastBus(roomId: string): BusFactory {
  return async (onSignal) => {
    const channel = new BroadcastChannel(`tutorbridge-live-${roomId}`)
    channel.onmessage = (event: MessageEvent<Signal>) => onSignal(event.data)
    return {
      send: (signal) => channel.postMessage(signal),
      close: () => channel.close(),
    }
  }
}
