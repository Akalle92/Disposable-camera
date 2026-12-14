import { useCallback, useEffect, useRef, useState } from 'react'

export const VOICE_LIMIT = 30 // seconds

export type Recording = { blob: Blob; ext: 'webm' | 'm4a' | 'ogg'; seconds: number; url: string }

type State = 'idle' | 'asking' | 'recording' | 'done' | 'denied' | 'unsupported'

const FORMATS: [string, Recording['ext']][] = [
  ['audio/webm;codecs=opus', 'webm'],
  ['audio/webm', 'webm'],
  ['audio/mp4', 'm4a'], // iPhone Safari
  ['audio/ogg;codecs=opus', 'ogg'],
]

function pickFormat(): [string, Recording['ext']] | null {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null
  for (const f of FORMATS) if (MediaRecorder.isTypeSupported?.(f[0])) return f
  return null
}

/** Records one short voice note with the phone's microphone. */
export function useRecorder() {
  const [state, setState] = useState<State>(() => (pickFormat() ? 'idle' : 'unsupported'))
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0) // 0..1, for the little meter
  const [rec, setRec] = useState<Recording | null>(null)
  const parts = useRef<{ recorder: MediaRecorder; stream: MediaStream; ctx: AudioContext | null; timer: number; raf: number; started: number } | null>(null)

  const cleanup = useCallback(() => {
    const c = parts.current
    if (!c) return
    window.clearInterval(c.timer)
    cancelAnimationFrame(c.raf)
    c.stream.getTracks().forEach((t) => t.stop())
    c.ctx?.close().catch(() => {})
    parts.current = null
    setLevel(0)
  }, [])

  const stop = useCallback(() => {
    const c = parts.current
    if (c && c.recorder.state !== 'inactive') c.recorder.stop()
  }, [])

  const start = useCallback(async () => {
    const format = pickFormat()
    if (!format) return setState('unsupported')
    setState('asking')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      return setState('denied')
    }
    const [mimeType, ext] = format
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48000 })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    recorder.onstop = () => {
      const seconds = Math.min(VOICE_LIMIT, Math.max(1, (performance.now() - (parts.current?.started ?? performance.now())) / 1000))
      cleanup()
      const blob = new Blob(chunks, { type: mimeType.split(';')[0] })
      if (blob.size < 500) return setState('idle') // a tap, not a recording
      setRec({ blob, ext, seconds, url: URL.createObjectURL(blob) })
      setState('done')
    }

    let ctx: AudioContext | null = null
    let raf = 0
    try {
      ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      ctx.createMediaStreamSource(stream).connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      const tick = () => {
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += ((v - 128) / 128) ** 2
        setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4))
        raf = requestAnimationFrame(tick)
        if (parts.current) parts.current.raf = raf
      }
      raf = requestAnimationFrame(tick)
    } catch {
      ctx = null // the meter is a nicety; recording still works
    }

    const started = performance.now()
    const timer = window.setInterval(() => {
      const s = (performance.now() - started) / 1000
      setElapsed(s)
      if (s >= VOICE_LIMIT) stop()
    }, 100)
    parts.current = { recorder, stream, ctx, timer, raf, started }
    setElapsed(0)
    recorder.start(250)
    setState('recording')
  }, [cleanup, stop])

  const clear = useCallback(() => {
    setRec((r) => {
      if (r) URL.revokeObjectURL(r.url)
      return null
    })
    setElapsed(0)
    setState(pickFormat() ? 'idle' : 'unsupported')
  }, [])

  useEffect(() => () => {
    const c = parts.current
    if (c) {
      c.recorder.onstop = null
      if (c.recorder.state !== 'inactive') c.recorder.stop()
    }
    cleanup()
  }, [cleanup])

  return { state, elapsed, level, rec, start, stop, clear }
}

export const clock = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`
