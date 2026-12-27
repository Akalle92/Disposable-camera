import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ensureGuestSession, loadConfig, supabase, type EventRow, type Settings } from '../lib/supabase'
import { allCopies, allFrames, allShots, deleteFrame, flushQueue, putCopy, putFrame, putShot, putVoice, releaseHeld, type KeptCopy, type PendingShot } from '../lib/queue'
import { photoFile, savePhotos } from '../lib/save'
import { clock, useRecorder, VOICE_LIMIT, type Recording } from '../lib/voice'
import { captureFrame, compressFile, makeThumb } from '../lib/image'
import { FlipIcon, Garland, MustardField, MustardStamp, Odometer, Petals, RollArt, Train } from '../art'
import billboard from '../assets/billboard.webp'
import heroMehendi from '../assets/hero-mehendi.webp'
import heroReception from '../assets/hero-reception.webp'
import heroWedding from '../assets/hero-wedding.webp'
import { APP_NAME } from '../lib/brand'
import { buzz, reducedMotion, setSound, shutterSound, soundOn, windSound } from '../lib/fx'

/** Each event's own welcome picture. The trial run shows the wedding's. */
const SCENES: Record<string, { src: string; alt: string }> = {
  mehendi: {
    src: heroMehendi,
    alt: 'A hand-painted picture of Gauri, in a yellow lehenga showing her mehendi, and Adi, in a white kurta, sitting under a tree hung with marigolds, with a steam train crossing the mustard fields behind them',
  },
  wedding: {
    src: heroWedding,
    alt: 'A hand-painted picture of Gauri in a maroon silk saree and Adi in a cream veshti, in jasmine garlands, walking hand in hand toward a tiled-roof mandapam between lotus ponds',
  },
  reception: {
    src: heroReception,
    alt: 'A hand-painted picture of Gauri in a pink saree and Adi in a suit walking hand in hand through a garden of lanterns and marigolds at dusk',
  },
}

const NAME_KEY = 'dc.guestName'
const WELCOMED_KEY = 'dc.welcomed'
const CONTACT_KEY = 'dc.contactSaved'

type Phase = 'loading' | 'error' | 'name' | 'event' | 'camera'

export default function Camera() {
  const [params] = useSearchParams()
  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState('')
  const [settings, setSettings] = useState<Settings | null>(null)
  const [events, setEvents] = useState<EventRow[]>([])
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [welcomed, setWelcomed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(WELCOMED_KEY) ?? '[]')
    } catch {
      return []
    }
  })
  const [used, setUsed] = useState(0) // confirmed or reserved on the server
  const [pending, setPending] = useState<PendingShot[]>([])

  const eventSlug = params.get('e') ?? ''
  // ?preview=welcome always shows the opening screen; ?preview=thanks shows the thank-you screen.
  // Neither uses up a shot or saves anything.
  const preview = params.get('preview')
  const [previewWelcome, setPreviewWelcome] = useState(preview === 'welcome')
  const location = params.get('loc')
  const event = events.find((e) => e.slug === eventSlug)

  const refreshPending = useCallback(async () => setPending(await allShots()), [])

  const refreshUsed = useCallback(async (slug: string) => {
    const { data, error } = await supabase.rpc('my_shot_count', { e: slug })
    if (!error && typeof data === 'number') setUsed(data)
  }, [])

  const sync = useCallback(async () => {
    await flushQueue(refreshPending)
    await refreshPending()
    if (eventSlug) await refreshUsed(eventSlug)
  }, [eventSlug, refreshPending, refreshUsed])

  // Start up: config, anonymous guest identity, leftover shots.
  useEffect(() => {
    ;(async () => {
      try {
        const cfg = await loadConfig()
        setSettings(cfg.settings)
        setEvents(cfg.events)
        await ensureGuestSession()
        await releaseHeld()
        await refreshPending()
      } catch (e) {
        setError(e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e))
        setPhase('error')
      }
    })()
  }, [refreshPending])

  // Decide which screen to show.
  useEffect(() => {
    if (!settings || phase === 'error') return
    // The welcome shows once at each event, with the name already filled in after the first time.
    if (previewWelcome || !name.trim() || (event && !welcomed.includes(event.slug))) setPhase('name')
    else if (!event) setPhase('event')
    else setPhase('camera')
  }, [settings, name, event, phase, welcomed, previewWelcome])

  // Keep sending in the background.
  useEffect(() => {
    if (phase !== 'camera') return
    sync()
    const t = setInterval(sync, 15000)
    const online = () => sync()
    window.addEventListener('online', online)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', online)
    }
  }, [phase, sync])

  if (preview === 'thanks')
    return (
      <ThankYou
        title={APP_NAME}
        guestName={name.trim() || 'Guest'}
        waiting={0}
        frames={[]}
        onNote={async () => {}}
        copies={[]}
        saving={false}
        status=""
        onSaveAll={() => {}}
        preview
        scene={SCENES[eventSlug] ?? SCENES.wedding}
      />
    )

  if (phase === 'loading') return <Centered><p className="muted">Loading the camera…</p></Centered>
  if (phase === 'error')
    return (
      <Centered>
        <h1>Something went wrong</h1>
        <p className="muted">The camera couldn't start. Check your connection and try again.</p>
        <p className="tiny muted">{error}</p>
        <button className="btn" onClick={() => window.location.reload()}>Try again</button>
      </Centered>
    )

  if (phase === 'name')
    return (
      <NameScreen
        title={APP_NAME}
        scene={SCENES[eventSlug] ?? SCENES.wedding}
        context={[event?.name, location].filter(Boolean).join(' · ')}
        limit={settings!.shot_limit}
        unlockAt={settings!.unlock_at}
        initial={name}
        onSave={(n) => {
          setPreviewWelcome(false)
          localStorage.setItem(NAME_KEY, n)
          setName(n)
          if (event && !welcomed.includes(event.slug)) {
            const next = [...welcomed, event.slug]
            localStorage.setItem(WELCOMED_KEY, JSON.stringify(next))
            setWelcomed(next)
          }
        }}
      />
    )

  if (phase === 'event')
    return (
      <Centered>
        <p className="eyebrow">{APP_NAME}</p>
        <h1>Scan the QR code at your event</h1>
        <p className="muted">Each event has its own camera. Look for the cards at the mehendi, the reception or the wedding.</p>
      </Centered>
    )

  const unsentHere = pending.filter((p) => p.event === eventSlug && !p.reserved).length
  const left = Math.max(0, settings!.shot_limit - used - unsentHere)
  const waiting = pending.length

  return (
    <CameraScreen
      title={APP_NAME}
      eventName={event!.name}
      eventSlug={eventSlug}
      left={left}
      limit={settings!.shot_limit}
      waiting={waiting}
      unlockAt={settings!.unlock_at}
      guestName={name}
      onChangeName={() => setName('')}
      onShot={async (blob, id) => {
        await putShot({
          id,
          blob,
          guest_name: name,
          event: eventSlug,
          location,
          note: null,
          taken_at: new Date().toISOString(),
        })
        await refreshPending()
        sync()
      }}
      onNote={async (id, note, voice) => {
        if (note) await saveNote(id, note)
        if (voice) await putVoice({ id, event: eventSlug, blob: voice.blob, ext: voice.ext, seconds: voice.seconds })
        await refreshPending()
        if (voice) sync()
      }}
    />
  )
}

/** Adds a note to a shot, whether it is still on the phone or already sent. */
async function saveNote(id: string, note: string) {
  const queued = (await allShots()).find((s) => s.id === id)
  if (queued && !queued.reserved) await putShot({ ...queued, note })
  const { error } = await supabase.rpc('set_photo_note', { photo_id: id, n: note })
  if (error && !queued) throw error
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="centered">
      <div className="card">{children}</div>
    </main>
  )
}

function NameScreen(p: { title: string; scene?: { src: string; alt: string }; context: string; limit: number; unlockAt: string; initial: string; onSave: (n: string) => void }) {
  const [value, setValue] = useState(p.initial)
  const developDate = new Date(p.unlockAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })
  return (
    <main className="screen enter">
      {p.scene ? (
        <div className="hero-scene">
          <img src={p.scene.src} width={780} height={1040} alt={p.scene.alt} />
        </div>
      ) : (
      <div className="hero hero-dusk hero-compact hero-field">
        <Garland />
        <Train />
        <figure className="drop-in billboard">
          <img
            src={billboard}
            width={520}
            height={690}
            alt="A painting of Gauri and Adi walking hand in hand in wedding silks in front of a tiled-roof mandapam, titled Gauri &amp; Aditya, ek nayi kahaani, 28 December"
          />
        </figure>
        <MustardField />
      </div>
      )}
      <form
        className="screen-body stagger"
        onSubmit={(e) => {
          e.preventDefault()
          if (!value.trim()) return
          buzz(12)
          p.onSave(value.trim().slice(0, 60))
        }}
      >
        <p className="eyebrow">{p.context || p.title}</p>
        <h1 className="filmi">{APP_NAME}</h1>
        <p className="muted lead">Take photos here and they go straight to Gauri and Adi. You keep a copy too.</p>
        <ol className="how">
          <li>
            <b>{p.limit} photos for this event</b>
            <span>Take them here, or add ones from your phone's gallery. There's no retake and no delete.</span>
          </li>
          <li>
            <b>Keep your copies</b>
            <span>Tap Save after any photo to put it in your phone's gallery.</span>
          </li>
          <li>
            <b>Gauri and Adi see them on {developDate}</b>
            <span>Every photo reaches them with your name, and a note or voice message if you add one.</span>
          </li>
        </ol>
        <div className="field">
          <label htmlFor="guest-name">Your name</label>
          <input
            id="guest-name"
            autoComplete="name"
            maxLength={60}
            placeholder="So the couple knows who took them"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <button className="btn btn-push btn-arrow" type="submit" disabled={!value.trim()}>
          Open the camera
          <span aria-hidden="true">→</span>
        </button>
      </form>
    </main>
  )
}

type CameraProps = {
  title: string
  eventName: string
  eventSlug: string
  left: number
  limit: number
  waiting: number
  unlockAt: string
  guestName: string
  onChangeName: () => void
  onShot: (blob: Blob, id: string) => Promise<void>
  onNote: (id: string, note: string, voice: Recording | null) => Promise<void>
}

type Shot = { id: string; number: number; url: string }

function CameraScreen(p: CameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  // Zoom: the phone's own lens zoom where the browser offers it, otherwise a digital crop.
  const [zoom, setZoom] = useState(1)
  const [zoomCaps, setZoomCaps] = useState<{ hw: boolean; min: number; max: number }>({ hw: false, min: 1, max: 4 })
  const [torchOk, setTorchOk] = useState(false)
  const [torch, setTorch] = useState(false)
  const [timer, setTimer] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const pinch = useRef<{ d: number; z: number } | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [flipTurns, setFlipTurns] = useState(0)
  const [camState, setCamState] = useState<'starting' | 'live' | 'fallback'>('starting')
  const [flash, setFlash] = useState(0) // a key, so every shot replays the animation
  const [winding, setWinding] = useState(0) // frame number being wound on, 0 = not winding
  const [frames, setFrames] = useState<Shot[]>([]) // this roll's frames that don't have a note yet, newest last
  const [camKey, setCamKey] = useState(0) // bump to restart the camera
  const [noteOpen, setNoteOpen] = useState(false)
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [sound, setSoundState] = useState(soundOn)
  const [copies, setCopies] = useState<KeptCopy[]>([]) // this guest's own copies for this event
  const [latest, setLatest] = useState<KeptCopy | null>(null) // newest photo, until it's saved or the next one is taken
  const [saving, setSaving] = useState(false)
  const low = p.left > 0 && p.left <= 3

  useEffect(() => {
    if (p.left === 0) return
    let stream: MediaStream | null = null
    let cancelled = false
    setCamState('starting')
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api')
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        })
        if (cancelled) return stream.getTracks().forEach((t) => t.stop())
        const v = videoRef.current!
        v.srcObject = stream
        await v.play()
        const track = stream.getVideoTracks()[0] ?? null
        trackRef.current = track
        type Caps = MediaTrackCapabilities & { zoom?: { min: number; max: number }; torch?: boolean }
        const caps = (track?.getCapabilities?.() ?? {}) as Caps
        if (caps.zoom && caps.zoom.max > caps.zoom.min) setZoomCaps({ hw: true, min: caps.zoom.min, max: Math.min(caps.zoom.max, 10) })
        else setZoomCaps({ hw: false, min: 1, max: 4 })
        setTorchOk(!!caps.torch)
        setTorch(false)
        setZoom(caps.zoom ? Math.max(1, caps.zoom.min) : 1)
        setCamState('live')
      } catch {
        if (!cancelled) setCamState('fallback')
      }
    })()
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [facing, camKey, p.left === 0]) // eslint-disable-line react-hooks/exhaustive-deps

  // Frames from earlier visits keep their note option, even once the roll is full.
  useEffect(() => {
    let urls: string[] = []
    let cancelled = false
    allFrames()
      .then(async (all) => {
        const mine = all.filter((f) => f.event === p.eventSlug).sort((a, b) => a.number - b.number || a.at - b.at)
        const extra = mine.slice(0, -24)
        await Promise.all(extra.map((f) => deleteFrame(f.id)))
        if (cancelled) return
        const keep = mine.slice(-24)
        urls = keep.map((f) => URL.createObjectURL(f.thumb))
        setFrames((prev) => {
          const seen = new Set(prev.map((f) => f.id))
          const saved = keep.map((f, i) => ({ id: f.id, number: f.number, url: urls[i] })).filter((f) => !seen.has(f.id))
          return [...saved, ...prev]
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [p.eventSlug])

  // The guest's copies from this event, including earlier visits.
  useEffect(() => {
    allCopies()
      .then((all) => setCopies(all.filter((c) => c.event === p.eventSlug).sort((a, b) => a.at - b.at)))
      .catch(() => {})
  }, [p.eventSlug])

  const save = async (list: KeptCopy[], what: string) => {
    if (saving || list.length === 0) return
    setSaving(true)
    try {
      const r = await savePhotos(list.map((c) => photoFile(c.blob, c.event, c.number)))
      if (r === 'cancelled') return
      if (list.length === 1 && list[0].id === latest?.id) setLatest(null)
      setToast({ key: Date.now(), text: r === 'downloaded' ? `${what} downloaded` : `${what} ready in your gallery` })
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const wait = (ms: number) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms))

  // offset: how many photos of this same batch were added before this one (uploads come in batches).
  const afterCapture = async (blob: Blob, offset = 0) => {
    const id = crypto.randomUUID()
    const number = p.limit - p.left + 1 + offset
    await p.onShot(blob, id)
    const thumb = await makeThumb(blob)
    putFrame({ id, event: p.eventSlug, number, thumb, at: Date.now() }).catch(() => {})
    const copy: KeptCopy = { id, event: p.eventSlug, number, blob, at: Date.now() }
    putCopy(copy).catch(() => {})
    setCopies((prev) => [...prev, copy])
    setLatest(copy)
    setNoteOpen(false)
    // advance the film
    setWinding(number)
    windSound()
    buzz([6, 45, 6, 45, 6, 45, 6])
    await wait(520)
    setWinding(0)
    setFrames((prev) => {
      const next = [...prev, { id, number, url: URL.createObjectURL(thumb) }]
      next.slice(0, -24).forEach((f) => URL.revokeObjectURL(f.url))
      return next.slice(-24)
    })
    const after = p.left - 1 - offset
    setToast({
      key: Date.now(),
      text: after === 0 ? 'Last photo taken' : `Photo ${String(number).padStart(2, '0')} taken${after <= 3 ? ` · ${after} left` : ''}`,
    })
  }

  const applyZoom = (z: number) => {
    const next = Math.round(Math.min(zoomCaps.max, Math.max(zoomCaps.min, z)) * 10) / 10
    setZoom(next)
    if (zoomCaps.hw) trackRef.current?.applyConstraints({ advanced: [{ zoom: next } as MediaTrackConstraintSet] }).catch(() => {})
  }

  const toggleTorch = () => {
    const on = !torch
    trackRef.current
      ?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      .then(() => setTorch(on))
      .catch(() => setTorchOk(false))
  }

  const onPointer = (e: React.PointerEvent, kind: 'down' | 'move' | 'up') => {
    const map = pointers.current
    if (kind === 'up') {
      map.delete(e.pointerId)
      if (map.size < 2) pinch.current = null
      return
    }
    if (kind === 'down') map.set(e.pointerId, { x: e.clientX, y: e.clientY })
    else if (map.has(e.pointerId)) map.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (map.size !== 2) return
    const [a, b] = [...map.values()]
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    if (!pinch.current) pinch.current = { d, z: zoom }
    else applyZoom(pinch.current.z * (d / pinch.current.d))
  }

  const shutter = async () => {
    if (busy || p.left === 0 || !videoRef.current) return
    setBusy(true)
    try {
      if (timer) {
        for (const n of [3, 2, 1]) {
          setCountdown(n)
          buzz(8)
          await new Promise((r) => setTimeout(r, 1000))
        }
        setCountdown(0)
      }
      shutterSound()
      buzz(22)
      setFlash((k) => k + 1)
      const blob = await captureFrame(videoRef.current, facing === 'user', zoomCaps.hw ? 1 : zoom)
      await wait(260)
      await afterCapture(blob)
    } catch {
      setToast({ key: Date.now(), text: "That photo didn't take. Please try again." })
    } finally {
      setCountdown(0)
      setBusy(false)
    }
  }

  // Recording a voice note can pause the camera on some phones; bring it back.
  const resumeCamera = () => {
    const v = videoRef.current
    const stream = v?.srcObject as MediaStream | null
    if (!v || !stream) return
    if (stream.getVideoTracks().some((t) => t.readyState === 'ended')) setCamKey((k) => k + 1)
    else if (v.paused) v.play().catch(() => setCamKey((k) => k + 1))
  }

  const closeNote = () => {
    setNoteOpen(false)
    resumeCamera()
  }

  const saveNote = async (shot: Shot, note: string, voice: Recording | null) => {
    const n = shot.number
    await p.onNote(shot.id, note, voice)
    deleteFrame(shot.id).catch(() => {})
    closeNote()
    setFrames((prev) => {
      URL.revokeObjectURL(shot.url)
      return prev.filter((f) => f.id !== shot.id)
    })
    const what = note && voice ? 'Note and voice note' : voice ? 'Voice note' : 'Note'
    setToast({ key: Date.now(), text: `${what} added to photo ${String(n).padStart(2, '0')}` })
  }

  if (p.left === 0) {
    return (
      <ThankYou
        scene={SCENES[p.eventSlug] ?? SCENES.wedding}
        title={p.title}
        guestName={p.guestName}
        waiting={p.waiting}
        frames={frames}
        onNote={saveNote}
        copies={copies}
        saving={saving}
        status={toast?.text ?? ''}
        onSaveAll={() => save(copies, copies.length === 1 ? 'Your photo is' : `Your ${copies.length} photos are`)}
      />
    )
  }

  const ready = camState === 'live' && !busy && winding === 0
  const developDate = new Date(p.unlockAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })

  return (
    <main className="camera body">
      <header className="plate plate-top">
        <span className="screw" aria-hidden="true" />
        <div className={`lamp ${ready ? 'is-on' : ''}`} title={ready ? 'Ready to shoot' : 'Not ready yet'}>
          <span className="lamp-bulb" aria-hidden="true" />
          <span className="emboss">{ready ? 'Ready' : 'Wait'}</span>
        </div>
        <button className="plate-upload" onClick={() => uploadRef.current?.click()} disabled={busy || winding > 0}>
          <UploadIcon /> Add from phone
        </button>
        <div className="plate-right">
          <div className={`counter-win ${low ? 'is-low' : ''}`} role="status" aria-label={`${p.left} ${p.left === 1 ? 'shot' : 'shots'} left`}>
            <span className="counter-tick" aria-hidden="true" />
            <Odometer value={p.left} low={low} />
          </div>
          <div className={`wheel ${winding ? 'is-winding' : ''}`} aria-hidden="true">
            <span className="wheel-ridges" />
          </div>
        </div>
      </header>

      <section className="wrap">
        <div className="wrap-band">
          <span className="wrap-brand">{p.title}</span>
          <span className="wrap-event">{p.eventName}</span>
        </div>

      <div className="vf-bezel">
      <div
        className={`viewfinder ${camState === 'live' ? 'is-live' : ''}`}
        onPointerDown={(e) => onPointer(e, 'down')}
        onPointerMove={(e) => onPointer(e, 'move')}
        onPointerUp={(e) => onPointer(e, 'up')}
        onPointerCancel={(e) => onPointer(e, 'up')}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className={facing === 'user' ? 'mirror' : ''}
          style={!zoomCaps.hw && zoom > 1 ? { scale: String(zoom) } : undefined}
        />
        {camState === 'live' && (
          <div className="vf-tools">
            {torchOk && (
              <button className={`vf-tool ${torch ? 'is-on' : ''}`} onClick={toggleTorch} aria-pressed={torch} aria-label="Light">
                <BoltIcon /> {torch ? 'On' : 'Light'}
              </button>
            )}
            <button className={`vf-tool ${timer ? 'is-on' : ''}`} onClick={() => setTimer((t) => !t)} aria-pressed={timer} aria-label="3 second timer">
              <TimerIcon /> {timer ? '3s' : 'Timer'}
            </button>
          </div>
        )}
        {camState === 'live' && (
          <div className="vf-zoom" role="group" aria-label="Zoom">
            {[1, 2, 3].filter((z) => z <= zoomCaps.max).map((z, _i, all) => {
              // The button nearest the current zoom is lit and shows the exact value while pinching.
              const near = all.reduce((b, k) => (Math.abs(zoom - k) < Math.abs(zoom - b) ? k : b), all[0])
              return (
                <button key={z} className={`vf-zoom-btn ${near === z ? 'is-on' : ''}`} onClick={() => applyZoom(z)} aria-label={`Zoom ${z} times`}>
                  {near === z ? `${Number.isInteger(zoom) ? zoom : zoom.toFixed(1)}×` : `${z}×`}
                </button>
              )
            })}
          </div>
        )}
        {countdown > 0 && <div key={countdown} className="vf-countdown" aria-live="assertive">{countdown}</div>}
        <div className="vf-vignette" aria-hidden="true" />
        <div className="vf-corners" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
        {camState === 'live' && p.waiting > 0 && (
          <span className="vf-pill">
            <span className="dot" /> Sending {p.waiting}
          </span>
        )}
        {low && camState === 'live' && !winding && frames.length === 0 && (
          <span className="vf-pill vf-pill-low">
            {p.left === 1 ? 'Last shot. Make it count!' : `${p.left} shots left. Make them count`}
          </span>
        )}
        {camState === 'starting' && (
          <div className="vf-msg">
            <div className="loading-film" aria-hidden="true">
              <span /><span /><span />
            </div>
            <p>Opening the camera…</p>
          </div>
        )}
        {camState === 'fallback' && (
          <div className="vf-msg">
            <p>We couldn't open the live camera here.</p>
            <button className="btn btn-gold" onClick={() => fileRef.current?.click()}>Take a photo</button>
          </div>
        )}
        {flash > 0 && <div key={flash} className="flash" aria-hidden="true" />}
        {winding > 0 && (
          <div className="film" aria-hidden="true">
            <div className="film-track">
              {[-2, -1, 0, 1, 2].map((o) => {
                const n = winding + o
                return (
                  <div key={o} className={`film-cell ${o === 0 ? 'film-cell-now' : ''}`}>
                    <div className="sprockets">{Array.from({ length: 5 }, (_, i) => <span key={i} />)}</div>
                    <div className="film-frame">{n > 0 && n <= p.limit ? String(n).padStart(2, '0') : ''}</div>
                    <div className="sprockets">{Array.from({ length: 5 }, (_, i) => <span key={i} />)}</div>
                  </div>
                )
              })}
            </div>
            <p className="film-caption">Got it. Ready for the next one…</p>
          </div>
        )}
        {(latest || frames.length > 0) && !noteOpen && !winding && (
          <div className="vf-actions">
            {latest && (
              <button className="vf-act vf-save" onClick={() => save([latest], `Photo ${String(latest.number).padStart(2, '0')} is`)} disabled={saving}>
                <SaveIcon /> Save
              </button>
            )}
            {frames.length > 0 && (
              <button className="vf-act vf-note" onClick={() => setNoteOpen(true)}>
                + Add a note to photo {String(frames[frames.length - 1].number).padStart(2, '0')}
                {frames.length > 1 && <span className="vf-note-more"> or {frames.length - 1} more</span>}
              </button>
            )}
          </div>
        )}
        {toast && (
          <div key={toast.key} className="toast" role="status">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
            {toast.text}
          </div>
        )}
      </div>
      </div>

        <div className="wrap-print">
          <p>
            <b>{p.limit} photos</b> Gauri and Adi see them on {developDate}
          </p>
          {copies.length > 1 && (
            <p>
              <button className="linklike" onClick={() => save(copies, `Your ${copies.length} photos are`)} disabled={saving}>
                Save my {copies.length} photos
              </button>
            </p>
          )}
        </div>
      </section>

      <footer className="plate plate-bottom">
        <button
          className="knob"
          aria-label="Switch camera"
          title="Switch camera"
          onClick={() => {
            buzz(8)
            setFlipTurns((t) => t + 1)
            setFacing((f) => (f === 'user' ? 'environment' : 'user'))
          }}
        >
          <span className="flip-icon" style={{ transform: `rotate(${flipTurns * 180}deg)` }}>
            <FlipIcon />
          </span>
        </button>
        <div className="shutter-well">
          <button className="shutter" aria-label="Take photo" disabled={busy || camState !== 'live' || winding > 0 || noteOpen} onClick={shutter}>
            <span className="shutter-cap" />
          </button>
        </div>
        <button
          className={`slide ${sound ? 'is-on' : ''}`}
          aria-label="Shutter sound"
          aria-pressed={sound}
          onClick={() => {
            setSound(!sound)
            setSoundState(!sound)
            buzz(8)
          }}
        >
          <span className="slide-track" aria-hidden="true"><span className="slide-nub" /></span>
          <span className="emboss">Sound {sound ? 'on' : 'off'}</span>
        </button>
      </footer>

      {noteOpen && frames.length > 0 && (
        <div className="note-overlay" role="dialog" aria-modal="true" aria-label="Add a note">
          <NoteCard frames={frames} onSave={saveNote} onCancel={closeNote} />
        </div>
      )}

      <input
        ref={uploadRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (!files.length || busy) return
          const take = files.slice(0, p.left)
          setBusy(true)
          let added = 0
          try {
            for (const f of take) {
              try {
                await afterCapture(await compressFile(f), added)
                added++
              } catch {
                /* skip a file the phone can't read */
              }
            }
          } finally {
            setBusy(false)
          }
          const skipped = files.length - added
          if (skipped > 0)
            setToast({
              key: Date.now(),
              text:
                added === 0
                  ? "Those photos couldn't be added. Please try again."
                  : `Added ${added}. ${files.length > p.left ? `Only ${p.left} photos were left for this event.` : `${skipped} couldn't be read.`}`,
            })
        }}
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          shutterSound()
          try {
            await afterCapture(await compressFile(f))
          } catch {
            setToast({ key: Date.now(), text: "That photo didn't take. Please try again." })
          }
        }}
      />

    </main>
  )
}

function NoteCard({ frames, onSave, onCancel }: { frames: Shot[]; onSave: (shot: Shot, note: string, voice: Recording | null) => Promise<void>; onCancel: () => void }) {
  const [pick, setPick] = useState(frames[frames.length - 1].id)
  const shot = frames.find((f) => f.id === pick) ?? frames[frames.length - 1]
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const voice = useRecorder()
  const frame = String(shot.number).padStart(2, '0')
  const left = 280 - note.length
  const recording = voice.state === 'recording' || voice.state === 'asking'
  const ready = (note.trim() || voice.rec) && !recording
  return (
    <form
      className="note-card"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!ready || saving) return
        setSaving(true)
        buzz([10, 60, 18])
        await onSave(shot, note.trim(), voice.rec)
      }}
    >
      <div className="note-head">
        <img className="note-thumb" src={shot.url} alt={`Photo ${frame}`} />
        <div>
          <p className="note-frame">Photo {frame}</p>
          <label htmlFor="note" className="note-title">Write on the back</label>
        </div>
        <div className="note-post" aria-hidden="true">
          <MustardStamp />
          <span className="postmark">Gauri &amp; Adi<br />28 · 12</span>
        </div>
      </div>
      {frames.length > 1 && (
        <div className="note-frames" role="radiogroup" aria-label="Which photo">
          {[...frames].reverse().map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={f.id === shot.id}
              className={`note-pick ${f.id === shot.id ? 'is-on' : ''}`}
              onClick={() => setPick(f.id)}
              disabled={saving}
            >
              <img src={f.url} alt="" />
              <span>{String(f.number).padStart(2, '0')}</span>
            </button>
          ))}
        </div>
      )}
      <textarea
        id="note"
        rows={3}
        maxLength={280}
        placeholder="Who's in it, or a wish for Gauri and Adi"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <VoiceRow voice={voice} disabled={saving} />
      <div className="note-actions">
        <button type="button" className="note-cancel" onClick={onCancel} disabled={saving}>Not now</button>
        <span className={`note-count ${left < 30 ? 'is-low' : ''}`} aria-live="polite">{note ? left : ''}</span>
        <button className="btn note-save" type="submit" disabled={!ready || saving}>
          {saving ? 'Saving…' : 'Add note'}
        </button>
      </div>
    </form>
  )
}

/** Record, listen back, record again. One voice note per photo, up to 30 seconds. */
function VoiceRow({ voice, disabled }: { voice: ReturnType<typeof useRecorder>; disabled: boolean }) {
  if (voice.state === 'unsupported') return null
  if (voice.state === 'recording' || voice.state === 'asking') {
    const pct = Math.min(100, (voice.elapsed / VOICE_LIMIT) * 100)
    return (
      <div className="voice-row is-recording" style={{ ['--lvl' as string]: voice.level.toFixed(2), ['--pct' as string]: `${pct}%` }}>
        <button type="button" className="voice-btn voice-stop" onClick={voice.stop} disabled={voice.state === 'asking'} aria-label="Stop recording">
          <span className="voice-square" aria-hidden="true" />
        </button>
        <div className="voice-meter" aria-hidden="true">
          <span /><span /><span /><span /><span /><span /><span />
        </div>
        <span className="voice-time" role="timer" aria-live="off">
          {voice.state === 'asking' ? 'Allow the microphone…' : `${clock(voice.elapsed)} / ${clock(VOICE_LIMIT)}`}
        </span>
        <span className="voice-progress" aria-hidden="true" />
      </div>
    )
  }
  if (voice.state === 'done' && voice.rec) {
    return (
      <div className="voice-row is-done">
        <audio className="voice-audio" controls src={voice.rec.url} preload="metadata" />
        <button type="button" className="linklike voice-redo" onClick={voice.clear} disabled={disabled}>
          Remove
        </button>
      </div>
    )
  }
  return (
    <div className="voice-row">
      <button type="button" className="voice-btn voice-rec" onClick={voice.start} disabled={disabled}>
        <MicIcon /> Record a voice note
      </button>
      <span className="voice-hint">
        {voice.state === 'denied' ? "The microphone is blocked. Allow it in your browser to record." : `Up to ${VOICE_LIMIT} seconds`}
      </span>
    </div>
  )
}

function UploadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="15" rx="2.5" />
      <path d="M8 13l3 3 5-6" />
    </svg>
  )
}

function BoltIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
    </svg>
  )
}

function TimerIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2M9 2h6" />
    </svg>
  )
}

function SaveIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  )
}

function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  )
}

function ThankYou(p: {
  title: string
  guestName: string
  waiting: number
  frames: Shot[]
  onNote: (shot: Shot, note: string, voice: Recording | null) => Promise<void>
  copies: KeptCopy[]
  saving: boolean
  status: string
  onSaveAll: () => void
  preview?: boolean
  scene?: { src: string; alt: string }
}) {
  const [noteOpen, setNoteOpen] = useState(false)
  const [saved, setSaved] = useState(() => !p.preview && localStorage.getItem(CONTACT_KEY) === '1')
  const [value, setValue] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle')
  const v = value.trim()
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
  const valid = isEmail
  return (
    <main className="screen enter">
      {p.scene ? (
        <div className="hero-scene hero-scene-thanks">
          <img src={p.scene.src} width={780} height={1040} alt={p.scene.alt} />
          <Petals />
        </div>
      ) : (
        <div className="hero hero-dusk hero-field">
          <Petals />
          <Train />
          <div className="pop-in">
            <RollArt label="Thank you" />
          </div>
          <MustardField />
        </div>
      )}
      <div className="screen-body stagger">
        <p className="eyebrow">{p.title}</p>
        <h1 className="filmi">Thank you, {p.guestName}!</h1>
        <p className="muted">
          All your photos are with Gauri and Adi, and they'll see them on 29 December. Once they have, they'll share a
          few favourites with the guests.
        </p>
        {(p.copies.length > 0 || p.preview) && (
          <button className="btn btn-push thanks-save" onClick={p.onSaveAll} disabled={p.saving}>
            <SaveIcon /> {p.preview ? 'Save all 24 of my photos' : p.copies.length === 1 ? 'Save my photo' : `Save all ${p.copies.length} of my photos`}
          </button>
        )}
        <p className="tiny muted thanks-status" role="status">{p.status}</p>
        {saved ? (
          <p className="thanks-saved">We'll send the photos your way.</p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!valid || state === 'saving') return
              if (p.preview) return setSaved(true)
              setState('saving')
              const { error } = await supabase.from('guest_contacts').insert({
                guest_name: p.guestName,
                email: v.toLowerCase(),
              })
              if (error) return setState('error')
              buzz([10, 60, 18])
              localStorage.setItem(CONTACT_KEY, '1')
              setSaved(true)
            }}
          >
            <div className="field">
              <label htmlFor="contact">Your email</label>
              <input
                id="contact"
                inputMode="email"
                autoComplete="email"
                maxLength={120}
                placeholder="So they can send you the photos"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  if (state === 'error') setState('idle')
                }}
              />
            </div>
            {state === 'error' && <p className="tiny error">That didn't save. Check your connection and try again.</p>}
            <button className="btn btn-push" type="submit" disabled={!valid || state === 'saving'}>
              {state === 'saving' ? 'Saving…' : 'Send me the photos'}
            </button>
          </form>
        )}
        {p.frames.length > 0 && (noteOpen ? (
          <NoteCard frames={p.frames} onSave={async (f, n, v) => { await p.onNote(f, n, v); setNoteOpen(false) }} onCancel={() => setNoteOpen(false)} />
        ) : (
          <button className="btn btn-outline thanks-note" onClick={() => setNoteOpen(true)}>
            <MicIcon /> Add a note to photo {String(p.frames[p.frames.length - 1].number).padStart(2, '0')}
            {p.frames.length > 1 ? ` or ${p.frames.length - 1} more` : ''}
          </button>
        ))}
        {p.preview && <p className="tiny muted push">Preview only: nothing on this screen is saved.</p>}
        {p.waiting > 0 && <p className="tiny muted push">Sending {p.waiting} more… keep this page open for a moment.</p>}
      </div>
    </main>
  )
}
