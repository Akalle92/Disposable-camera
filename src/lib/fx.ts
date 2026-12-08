// Feedback effects: shutter sound, film-wind sound and haptics.
// Everything here fails silently: no sound or vibration is ever required.

let ctx: AudioContext | null = null
const SOUND_KEY = 'dc.sound'

export const soundOn = () => localStorage.getItem(SOUND_KEY) !== 'off'
export const setSound = (on: boolean) => localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

function audio() {
  if (!soundOn()) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function noiseBurst(a: AudioContext, at: number, dur: number, freq: number, gain: number) {
  const len = Math.max(1, Math.floor(a.sampleRate * dur))
  const buf = a.createBuffer(1, len, a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3
  const src = a.createBufferSource()
  src.buffer = buf
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = 0.9
  const g = a.createGain()
  g.gain.value = gain
  src.connect(f).connect(g).connect(a.destination)
  src.start(at)
}

/** A plasticky two-part disposable-camera "ka-chick". */
export function shutterSound() {
  const a = audio()
  if (!a) return
  const t = a.currentTime
  noiseBurst(a, t, 0.035, 2400, 0.9)
  noiseBurst(a, t + 0.06, 0.05, 1300, 0.7)
}

/** The ratchety thumbwheel advancing the film. */
export function windSound() {
  const a = audio()
  if (!a) return
  const t = a.currentTime
  for (let i = 0; i < 7; i++) noiseBurst(a, t + i * 0.055, 0.018, 3200 - i * 120, 0.35)
}

export function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* not supported */
  }
}
