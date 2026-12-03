export function speak(text: string, language: 'en' | 'kn'): { ok: true } | { ok: false; reason: 'missing' | 'no-kannada-voice' } {
  if (typeof window === 'undefined' || !window.speechSynthesis) return { ok: false, reason: 'missing' }
  const voices = window.speechSynthesis.getVoices()
  const wanted = language === 'kn' ? 'kn' : 'en'
  const voice = voices.find((item) => item.lang.toLowerCase().startsWith(wanted))
  if (language === 'kn' && !voice) return { ok: false, reason: 'no-kannada-voice' }
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = language === 'kn' ? 'kn-IN' : 'en-IN'
  if (voice) utterance.voice = voice
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
  return { ok: true }
}
