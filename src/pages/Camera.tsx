import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ensureGuestSession, loadConfig, supabase, type EventRow, type Settings } from '../lib/supabase'
import { allShots, flushQueue, putShot, releaseHeld, type PendingShot } from '../lib/queue'
import { captureFrame, compressFile } from '../lib/image'
import { CameraArt, FlipIcon, Garland, Odometer, Petals, RollArt } from '../art'
import { buzz, reducedMotion, setSound, shutterSound, soundOn, windSound } from '../lib/fx'

const NAME_KEY = 'dc.guestName'

type Phase = 'loading' | 'error' | 'name' | 'event' | 'camera'

export default function Camera() {
  const [params, setParams] = useSearchParams()
  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState('')
  const [settings, setSettings] = useState<Settings | null>(null)
  const [events, setEvents] = useState<EventRow[]>([])
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [used, setUsed] = useState(0) // confirmed or reserved on the server
  const [pending, setPending] = useState<PendingShot[]>([])
  const [rolls, setRolls] = useState<{ slug: string; name: string; used: number }[]>([])

  const eventSlug = params.get('e') ?? ''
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
        setError(e instanceof Error ? e.message : String(e))
        setPhase('error')
      }
    })()
  }, [refreshPending])

  // Decide which screen to show.
  useEffect(() => {
    if (!settings || phase === 'error') return
    if (!name.trim()) setPhase('name')
    else if (!event) setPhase('event')
    else setPhase('camera')
  }, [settings, name, event, phase])

  // When this roll is used up, show how the other rolls stand.
  const rollFinished =
    !!settings && phase === 'camera' &&
    settings.shot_limit - used - pending.filter((p) => p.event === eventSlug && !p.reserved).length <= 0
  useEffect(() => {
    if (!rollFinished || !settings) return
    const list = events.filter((e) => !e.always_visible || e.slug === eventSlug)
    Promise.all(
      list.map(async (e) => {
        if (e.slug === eventSlug) return settings.shot_limit
        const { data } = await supabase.rpc('my_shot_count', { e: e.slug })
        return typeof data === 'number' ? data : 0
      }),
    ).then((counts) => setRolls(list.map((e, i) => ({ slug: e.slug, name: e.name, used: counts[i] }))))
  }, [rollFinished, settings, events, eventSlug])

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
        title={settings!.title}
        context={[event?.name, location].filter(Boolean).join(' · ')}
        limit={settings!.shot_limit}
        initial={name}
        onSave={(n) => {
          localStorage.setItem(NAME_KEY, n)
          setName(n)
        }}
      />
    )

  if (phase === 'event')
    return (
      <Centered>
        <p className="eyebrow">{settings!.title}</p>
        <h1>Which event are you at?</h1>
        <div className="stack">
          {events
            .filter((e) => e.slug !== 'trial' || eventSlug === 'trial')
            .map((e) => (
              <button key={e.slug} className="btn btn-outline" onClick={() => setParams({ e: e.slug })}>
                {e.name}
              </button>
            ))}
        </div>
      </Centered>
    )

  const unsentHere = pending.filter((p) => p.event === eventSlug && !p.reserved).length
  const left = Math.max(0, settings!.shot_limit - used - unsentHere)
  const waiting = pending.length

  return (
    <CameraScreen
      title={settings!.title}
      eventName={event!.name}
      left={left}
      limit={settings!.shot_limit}
      waiting={waiting}
      unlockAt={settings!.unlock_at}
      guestName={name}
      rolls={rolls}
      onChangeName={() => setName('')}
      onShot={async (blob, note, id) => {
        const shot: PendingShot = {
          id,
          blob,
          guest_name: name,
          event: eventSlug,
          location,
          note: note ?? null,
          taken_at: new Date().toISOString(),
          held: note === undefined,
        }
        if (note === undefined) {
          await putShot({ ...shot, note: null })
        } else {
          const existing = (await allShots()).find((s) => s.id === id)
          await putShot({ ...(existing ?? shot), note: note || null, held: false })
          sync()
        }
        await refreshPending()
      }}
    />
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="centered">
      <div className="card">{children}</div>
    </main>
  )
}

function NameScreen(p: { title: string; context: string; limit: number; initial: string; onSave: (n: string) => void }) {
  const [value, setValue] = useState(p.initial)
  return (
    <main className="screen enter">
      <div className="hero hero-maroon">
        <Garland />
        <div className="drop-in">
          <CameraArt tag={p.title} />
        </div>
      </div>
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
        <h1>A disposable camera, just for today</h1>
        <p className="muted">
          You get {p.limit} shots. You won't see them again: they'll be developed for Gauri and Adi after the wedding.
        </p>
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
  left: number
  limit: number
  waiting: number
  unlockAt: string
  guestName: string
  rolls: { slug: string; name: string; used: number }[]
  onChangeName: () => void
  onShot: (blob: Blob, note: string | undefined, id: string) => Promise<void>
}

type Shot = { id: string; blob: Blob; number: number }

function CameraScreen(p: CameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [flipTurns, setFlipTurns] = useState(0)
  const [camState, setCamState] = useState<'starting' | 'live' | 'fallback'>('starting')
  const [flash, setFlash] = useState(0) // a key, so every shot replays the animation
  const [winding, setWinding] = useState(0) // frame number being wound on, 0 = not winding
  const [noteFor, setNoteFor] = useState<Shot | null>(null)
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [sound, setSoundState] = useState(soundOn)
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
        setCamState('live')
      } catch {
        if (!cancelled) setCamState('fallback')
      }
    })()
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [facing, p.left === 0]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const wait = (ms: number) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms))

  const afterCapture = async (blob: Blob) => {
    const id = crypto.randomUUID()
    const number = p.limit - p.left + 1
    await p.onShot(blob, undefined, id)
    // advance the film
    setWinding(number)
    windSound()
    buzz([6, 45, 6, 45, 6, 45, 6])
    await wait(520)
    setNoteFor({ id, blob, number })
  }

  const shutter = async () => {
    if (busy || p.left === 0 || !videoRef.current) return
    setBusy(true)
    try {
      shutterSound()
      buzz(22)
      setFlash((k) => k + 1)
      const blob = await captureFrame(videoRef.current, facing === 'user')
      await wait(260)
      await afterCapture(blob)
    } finally {
      setBusy(false)
    }
  }

  const finishNote = async (note: string) => {
    if (!noteFor) return
    await p.onShot(noteFor.blob, note, noteFor.id)
    const left = p.limit - noteFor.number
    setNoteFor(null)
    setWinding(0)
    setToast({
      key: Date.now(),
      text: left > 0 ? `Frame ${String(noteFor.number).padStart(2, '0')} saved${note ? ' with your note' : ''}` : 'Last frame saved',
    })
  }

  if (p.left === 0 && !noteFor) {
    const date = new Date(p.unlockAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    return (
      <main className="screen enter">
        <div className="hero hero-pink">
          <Petals />
          <div className="pop-in">
            <RollArt label={p.eventName} />
          </div>
        </div>
        <div className="screen-body stagger">
          <p className="eyebrow">{p.title} · {p.eventName}</p>
          <h1>That's the whole roll!</h1>
          <p className="muted">
            Thank you, {p.guestName}. All {p.limit} shots are off to be developed. Gauri and Adi will see them on {date}.
          </p>
          <div className="rolls">
            {p.rolls.map((r) => (
              <div key={r.slug} className="roll-row">
                <span>{r.name}</span>
                <span className={r.used >= p.limit ? 'roll-done' : 'muted'}>
                  {r.used >= p.limit ? `${p.limit} of ${p.limit} shot` : r.used ? `${p.limit - r.used} shots left` : 'Fresh roll'}
                </span>
              </div>
            ))}
          </div>
          {p.waiting > 0 ? (
            <p className="tiny muted push">Sending {p.waiting} more… keep this page open for a moment.</p>
          ) : (
            <p className="tiny muted push">A fresh roll waits for you at the other events.</p>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="camera">
      <header className="cam-top">
        <div className="cam-id">
          <div className="cam-tag">{p.title}</div>
          <div className="cam-event">{p.eventName}</div>
          <button className="linklike" onClick={p.onChangeName}>Shooting as {p.guestName}</button>
        </div>
        <div className={`counter ${low ? 'counter-low' : ''}`} role="status" aria-label={`${p.left} shots left`}>
          <Odometer value={p.left} low={low} />
          <span className="counter-label">{p.left === 1 ? 'shot left' : 'shots left'}</span>
        </div>
      </header>

      <div className={`viewfinder ${camState === 'live' ? 'is-live' : ''}`}>
        <video ref={videoRef} playsInline muted className={facing === 'user' ? 'mirror' : ''} />
        <div className="vf-vignette" aria-hidden="true" />
        <div className="vf-corners" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
        {camState === 'live' && p.waiting > 0 && (
          <span className="vf-pill">
            <span className="dot" /> Sending {p.waiting}
          </span>
        )}
        {low && camState === 'live' && !winding && (
          <span className="vf-pill vf-pill-low">
            {p.left === 1 ? 'Last shot. Make it count!' : `${p.left} shots left. Make them count`}
          </span>
        )}
        {camState === 'starting' && (
          <div className="vf-msg">
            <div className="loading-film" aria-hidden="true">
              <span /><span /><span />
            </div>
            <p>Loading film…</p>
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
            <p className="film-caption">Exposed. Winding on…</p>
          </div>
        )}
        {toast && (
          <div key={toast.key} className="toast" role="status">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
            {toast.text}
          </div>
        )}
      </div>

      <footer className="cam-bottom">
        <button
          className="icon-btn"
          aria-label={sound ? 'Turn shutter sound off' : 'Turn shutter sound on'}
          aria-pressed={sound}
          title={sound ? 'Sound on' : 'Sound off'}
          onClick={() => {
            setSound(!sound)
            setSoundState(!sound)
            buzz(8)
          }}
        >
          {sound ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z" /><path d="M22 9l-6 6" /><path d="M16 9l6 6" /></svg>
          )}
        </button>
        <button className="shutter" aria-label="Take photo" disabled={busy || camState !== 'live' || winding > 0} onClick={shutter}>
          <span className="shutter-cap" />
        </button>
        <button
          className="icon-btn"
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
      </footer>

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
          await afterCapture(await compressFile(f))
        }}
      />

      {noteFor && <NoteSheet number={noteFor.number} limit={p.limit} onDone={finishNote} />}
    </main>
  )
}

const STARTERS = [
  { label: 'Who is in it?', text: 'In this: ' },
  { label: 'A wish for them', text: 'Wishing you both ' },
  { label: 'What just happened', text: 'This was right after ' },
]

function NoteSheet({ number, limit, onDone }: { number: number; limit: number; onDone: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('')
  const [state, setState] = useState<'open' | 'saving' | 'closing'>('open')
  const taRef = useRef<HTMLTextAreaElement>(null)
  const done = async (n: string) => {
    if (state !== 'open') return
    setState('saving')
    buzz(n ? [10, 60, 18] : 10)
    await new Promise((r) => setTimeout(r, reducedMotion() ? 0 : 380))
    setState('closing')
    await new Promise((r) => setTimeout(r, reducedMotion() ? 0 : 240))
    await onDone(n)
  }
  return (
    <div className={`sheet-backdrop ${state === 'closing' ? 'is-closing' : ''}`}>
      <form
        className="sheet"
        onSubmit={(e) => {
          e.preventDefault()
          done(note.trim())
        }}
      >
        <span className="sheet-handle" aria-hidden="true" />
        <p className="eyebrow">Frame {number} of {limit} exposed</p>
        <label htmlFor="note">Add a note for the couple</label>
        <textarea
          ref={taRef}
          id="note"
          rows={3}
          maxLength={280}
          placeholder="Who's in it, or a wish for Gauri and Adi"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="sheet-meta">
          <div className="chips">
            {STARTERS.map((s) => (
              <button
                key={s.label}
                type="button"
                className="chip"
                onClick={() => {
                  buzz(6)
                  setNote((n) => (n.trim() ? n : s.text))
                  requestAnimationFrame(() => {
                    const t = taRef.current
                    if (t) {
                      t.focus()
                      t.setSelectionRange(t.value.length, t.value.length)
                    }
                  })
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className={`tiny count ${note.length > 250 ? 'count-warn' : 'muted'}`}>{280 - note.length} left</span>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" disabled={state !== 'open'} onClick={() => done('')}>
            Skip note
          </button>
          <button type="submit" className={`btn btn-save ${state !== 'open' ? 'is-saved' : ''}`} disabled={state !== 'open'}>
            {state === 'open' ? (
              'Save shot'
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="tick" d="M5 12l5 5L20 7" /></svg>
                Saved
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
