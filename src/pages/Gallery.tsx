import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import JSZip from 'jszip'
import { DateStamp, DownloadIcon, PrintsArt } from '../art'
import { APP_NAME } from '../lib/brand'
import { SCENES } from '../lib/scenes'
import { buzz } from '../lib/fx'
import { loadConfig, supabase, type EventRow, type Photo, type Settings } from '../lib/supabase'

type View = Photo & { url: string; voiceUrl: string | null }

export default function Gallery() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [events, setEvents] = useState<EventRow[]>([])
  const [viewer, setViewer] = useState<boolean | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    loadConfig().then((c) => {
      setSettings(c.settings)
      setEvents(c.events)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const signedIn = session && !session.user.is_anonymous && session.user.email

  useEffect(() => {
    if (!signedIn) return setViewer(null)
    supabase.rpc('is_viewer').then(({ data }) => setViewer(Boolean(data)))
  }, [signedIn])

  if (session === undefined || !settings) return <Shell><p className="muted">Loading…</p></Shell>
  // ?preview=gallery shows the gallery's look with sample prints, no sign-in and no real photos.
  if (new URLSearchParams(location.search).get('preview') === 'gallery')
    return <Photos settings={settings} events={events} email="" preview />
  if (!signedIn) return <SignIn title={settings.title} />
  if (viewer === null) return <Shell><p className="muted">Checking your access…</p></Shell>
  if (!viewer)
    return (
      <Shell>
        <h1>This gallery is private</h1>
        <p className="muted">
          {session.user.email} isn't on the list of people who can see the photos. Try the email address you gave the
          organisers.
        </p>
        <button className="btn btn-outline" onClick={() => supabase.auth.signOut()}>Use another email</button>
      </Shell>
    )
  return <Photos settings={settings} events={events} email={session.user.email!} />
}

function Shell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <main className={wide ? 'gallery' : 'centered'}>
      {wide ? children : <div className="card">{children}</div>}
    </main>
  )
}

function SignIn({ title }: { title: string }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [msg, setMsg] = useState('')
  return (
    <main className="screen dark">
      <div className="hero hero-maroon">
        <PrintsArt />
      </div>
      <form
        className="screen-body"
        onSubmit={async (e) => {
          e.preventDefault()
          setState('sending')
          const { error } = await supabase.auth.signInWithOtp({
            email: email.trim().toLowerCase(),
            options: { emailRedirectTo: new URL('gallery', window.location.origin + import.meta.env.BASE_URL).toString() },
          })
          if (error) {
            setMsg(error.message)
            setState('error')
          } else setState('sent')
        }}
      >
        <p className="eyebrow">{title}</p>
        <h1>The darkroom</h1>
        {state === 'sent' ? (
          <p className="muted">Check {email} for your sign-in link. It opens the photos right here.</p>
        ) : (
          <>
            <p className="muted">Only Ankur, Bhuvi, Gauri and Adi can open this. We'll email you a sign-in link, no password.</p>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            {state === 'error' && <p className="error">We couldn't send the link ({msg}). Wait a minute and try again.</p>}
            <button className="btn btn-gold btn-push" type="submit" disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
            </button>
          </>
        )}
      </form>
    </main>
  )
}

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const ms = Math.max(0, new Date(to).getTime() - now)
  const d = Math.floor(ms / 864e5)
  const h = Math.floor((ms % 864e5) / 36e5)
  const m = Math.floor((ms % 36e5) / 6e4)
  const s = Math.floor((ms % 6e4) / 1e3)
  return (
    <div className="countdown">
      {[
        [d, 'days'],
        [h, 'hours'],
        [m, 'min'],
        [s, 'sec'],
      ].map(([v, l]) => (
        <div key={l as string}>
          <span key={String(v)} className="flip">{String(v).padStart(2, '0')}</span>
          <small>{l}</small>
        </div>
      ))}
    </div>
  )
}

const SAMPLE: [string, string, string | null][] = [
  ['Priya', 'mehendi', 'Gauri’s mehendi is the darkest I’ve ever seen!'],
  ['Rohan', 'mehendi', null],
  ['Meera', 'reception', 'Adi finally danced'],
  ['Sanjay', 'reception', null],
  ['Ananya', 'wedding', 'Ja Gauri, jee le apni zindagi'],
  ['Kiran', 'wedding', null],
]

function samplePhotos(): View[] {
  return SAMPLE.map(([guest_name, event, note], i) => ({
    id: `sample-${i}`,
    guest_name,
    event,
    location: null,
    note,
    storage_path: '',
    taken_at: new Date(Date.UTC(2026, 11, 26 + (i >> 1), 12, i * 7)).toISOString(),
    voice_path: null,
    voice_seconds: null,
    url: SCENES[event].src,
    voiceUrl: null,
  }))
}

function Photos({ settings, events, email, preview }: { settings: Settings; events: EventRow[]; email: string; preview?: boolean }) {
  const [photos, setPhotos] = useState<View[] | null>(null)
  const [eventFilter, setEventFilter] = useState('all')
  const [guestFilter, setGuestFilter] = useState('all')
  const [notesOnly, setNotesOnly] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [zipState, setZipState] = useState('')
  const [zipPct, setZipPct] = useState(0)
  const unlocked = new Date(settings.unlock_at).getTime() <= Date.now()

  const load = useCallback(async () => {
    if (preview) return setPhotos(samplePhotos())
    // Trial-run photos are tests: they never show in the gallery.
    const hidden = new Set(events.filter((e) => e.always_visible).map((e) => e.slug))
    const all: Photo[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('photos')
        .select('id, guest_name, event, location, note, storage_path, taken_at, voice_path, voice_seconds')
        .order('taken_at')
        .range(from, from + 999)
      if (error) throw error
      all.push(...(data as Photo[]).filter((p) => !hidden.has(p.event)))
      if (data.length < 1000) break
    }
    const views: View[] = []
    for (let i = 0; i < all.length; i += 500) {
      const chunk = all.slice(i, i + 500)
      const { data } = await supabase.storage.from('photos').createSignedUrls(chunk.map((p) => p.storage_path), 6 * 3600)
      const withVoice = chunk.filter((p) => p.voice_path)
      const voices = new Map<string, string>()
      if (withVoice.length) {
        const v = await supabase.storage.from('voices').createSignedUrls(withVoice.map((p) => p.voice_path!), 6 * 3600)
        withVoice.forEach((p, j) => v.data?.[j]?.signedUrl && voices.set(p.id, v.data[j].signedUrl))
      }
      chunk.forEach((p, j) => views.push({ ...p, url: data?.[j]?.signedUrl ?? '', voiceUrl: voices.get(p.id) ?? null }))
    }
    setPhotos(views)
  }, [events, preview])

  useEffect(() => {
    load().catch(() => setPhotos([]))
  }, [load])

  const eventName = useCallback((slug: string) => events.find((e) => e.slug === slug)?.name ?? slug, [events])

  const guests = useMemo(() => [...new Set((photos ?? []).map((p) => p.guest_name))].sort((a, b) => a.localeCompare(b)), [photos])
  const shown = useMemo(
    () =>
      (photos ?? []).filter(
        (p) =>
          (eventFilter === 'all' || p.event === eventFilter) &&
          (guestFilter === 'all' || p.guest_name === guestFilter) &&
          (!notesOnly || p.note || p.voiceUrl),
      ),
    [photos, eventFilter, guestFilter, notesOnly],
  )


  const downloadZip = async () => {
    const PART = 300
    const parts = Math.ceil(shown.length / PART)
    for (let part = 0; part < parts; part++) {
      const zip = new JSZip()
      const slice = shown.slice(part * PART, (part + 1) * PART)
      const rows = [['file', 'event', 'guest', 'location', 'taken_at', 'note', 'voice_note']]
      let done = 0
      await Promise.all(
        Array.from({ length: 6 }, async (_, worker) => {
          for (let i = worker; i < slice.length; i += 6) {
            const p = slice[i]
            const file = fileName(p, eventName(p.event))
            const res = await fetch(p.url)
            if (res.ok) zip.file(file, await res.blob())
            let voiceFile = ''
            if (p.voiceUrl && p.voice_path) {
              const v = await fetch(p.voiceUrl)
              if (v.ok) {
                voiceFile = file.replace(/\.jpg$/, '.' + p.voice_path.split('.').pop())
                zip.file(voiceFile, await v.blob())
              }
            }
            rows.push([file, eventName(p.event), p.guest_name, p.location ?? '', p.taken_at, p.note ?? '', voiceFile])
            done++
            setZipPct(((part * PART + done) / shown.length) * 100)
            setZipState(`Preparing${parts > 1 ? ` part ${part + 1} of ${parts}` : ''}: ${done} of ${slice.length}`)
          }
        }),
      )
      zip.file('notes.csv', rows.map((r) => r.map(csv).join(',')).join('\n'))
      setZipState('Zipping…')
      const blob = await zip.generateAsync({ type: 'blob' })
      const label = eventFilter === 'all' ? 'all-events' : eventFilter
      save(blob, `wedding-photos-${label}${parts > 1 ? `-part${part + 1}` : ''}.zip`)
    }
    setZipState('')
    setZipPct(0)
    buzz([10, 60, 10])
  }

  if (!unlocked && photos && photos.length === 0)
    return <Locked settings={settings} events={events} email={email} />

  return (
    <Shell wide>
      <header className="g-band g-painted">
        <div className="g-scene" aria-hidden="true">
          {eventFilter !== 'all' && SCENES[eventFilter] ? (
            <img key={eventFilter} className="g-scene-one" src={SCENES[eventFilter].src} alt="" />
          ) : (
            <div className="g-scene-strip">
              {(['mehendi', 'reception', 'wedding'] as const).map((k) => (
                <img key={k} src={SCENES[k].src} alt="" />
              ))}
            </div>
          )}
        </div>
        <div className="g-head">
          <div>
            <p className="eyebrow">{APP_NAME}</p>
            <h1 className="filmi">Developed photos</h1>
            <p className="hero-line g-line">Ja Gauri, ja. Every frame your guests took is here.</p>
            <p className="muted">
              {photos ? `${photos.length} photos from ${guests.length} guests, ${photos.filter((p) => p.note || p.voiceUrl).length} with notes` : 'Loading photos…'}
            </p>
          </div>
          <div className="g-actions">
            <button className="btn btn-gold btn-progress" disabled={!shown.length || !!zipState} onClick={downloadZip}>
              {zipState && <span className="progress-fill" style={{ width: `${zipPct}%` }} aria-hidden="true" />}
              <DownloadIcon />
              {zipState || `Download ${shown.length} photos`}
            </button>
            <button className="btn btn-outline-light" onClick={() => supabase.auth.signOut()}>Sign out</button>
          </div>
        </div>
      </header>
      <div className="g-main">

      <div className="filters">
        <div className="chips" role="group" aria-label="Event">
          {[{ slug: 'all', name: 'All events' }, ...events.filter((e) => photos?.some((p) => p.event === e.slug))].map((e) => (
            <button
              key={e.slug}
              className={`chip ${eventFilter === e.slug ? 'on' : ''}`}
              aria-pressed={eventFilter === e.slug}
              onClick={() => setEventFilter(e.slug)}
            >
              {e.name}
              <span className="chip-n">{(photos ?? []).filter((p) => e.slug === 'all' || p.event === e.slug).length}</span>
            </button>
          ))}
        </div>
        <label className="inline">
          <span>Guest</span>
          <select value={guestFilter} onChange={(e) => setGuestFilter(e.target.value)}>
            <option value="all">Everyone</option>
            {guests.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="inline">
          <input type="checkbox" checked={notesOnly} onChange={(e) => setNotesOnly(e.target.checked)} />
          <span>Only shots with notes</span>
        </label>
      </div>

      {photos && shown.length === 0 && (
        <div className="empty">
          <p>No photos match these filters.</p>
          <button
            className="btn btn-outline"
            onClick={() => {
              setEventFilter('all')
              setGuestFilter('all')
              setNotesOnly(false)
            }}
          >
            Show all photos
          </button>
        </div>
      )}

      {!photos && (
        <div className="grid" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="tile tile-skel" />
          ))}
        </div>
      )}

      <div className="grid" key={`${eventFilter}|${guestFilter}|${notesOnly}`}>
        {shown.map((p, i) => (
          <Print key={p.id} photo={p} index={i} event={eventName(p.event)} onOpen={() => setOpen(i)} />
        ))}
      </div>

      </div>

      {open !== null && shown[open] && (
        <Lightbox
          photos={shown}
          index={open}
          eventName={eventName}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </Shell>
  )
}

/** A print that "develops" (dark and blurry, then full colour) as it scrolls into view. */
function Print({ photo, index, event, onOpen }: { photo: View; index: number; event: string; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [seen, setSeen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <button
      ref={ref}
      className={`tile ${seen ? 'is-seen' : ''} ${seen && loaded ? 'is-developed' : ''}`}
      style={{ ['--tilt' as string]: `${((index * 7) % 5 - 2) * 0.6}deg`, ['--delay' as string]: `${(index % 4) * 0.12}s` }}
      onClick={onOpen}
    >
      <span className="tile-photo">
        <img src={photo.url} alt={photo.note ?? `Photo by ${photo.guest_name}`} loading="lazy" onLoad={() => setLoaded(true)} />
        <DateStamp date={photo.taken_at} />
      </span>
      <span className="tile-cap">
        <b>
          {photo.guest_name} <em>· {event}</em>
        </b>
        {photo.note && <span className="hand">{photo.note}</span>}
        {photo.voiceUrl && <span className="voice-chip">Voice note{photo.voice_seconds ? ` · 0:${String(photo.voice_seconds).padStart(2, '0')}` : ''}</span>}
      </span>
    </button>
  )
}

function Lightbox(p: {
  photos: View[]
  index: number
  eventName: (s: string) => string
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const ph = p.photos[p.index]
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [dx, setDx] = useState(0)
  const closeRef = useRef<HTMLButtonElement>(null)
  const go = useCallback(
    (d: number) => {
      const n = p.index + d
      if (n >= 0 && n < p.photos.length) p.onIndex(n)
    },
    [p],
  )
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus()
    }
  }, [go, p])
  const name = fileName(ph, p.eventName(ph.event)).split('/')[1]
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Photo ${p.index + 1} of ${p.photos.length}`} onClick={p.onClose}>
      <figure
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchMove={(e) => {
          if (!touch.current) return
          const x = e.touches[0].clientX - touch.current.x
          if (Math.abs(x) > Math.abs(e.touches[0].clientY - touch.current.y)) setDx(x)
        }}
        onTouchEnd={() => {
          if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
          setDx(0)
          touch.current = null
        }}
      >
        <div className="lb-photo">
          <img key={ph.id} src={ph.url} alt={ph.note ?? ''} style={{ transform: dx ? `translateX(${dx}px) rotate(${dx / 40}deg)` : undefined }} />
          <DateStamp date={ph.taken_at} />
          <button className="lb-nav lb-prev" aria-label="Previous photo" disabled={p.index === 0} onClick={() => go(-1)}>
            ‹
          </button>
          <button className="lb-nav lb-next" aria-label="Next photo" disabled={p.index === p.photos.length - 1} onClick={() => go(1)}>
            ›
          </button>
        </div>
        <figcaption>
          {ph.note ? <p className="lb-note hand">{ph.note}</p> : !ph.voiceUrl && <p className="lb-note lb-nonote">No note on this one</p>}
          {ph.voiceUrl && <audio key={ph.id} className="lb-voice" controls preload="none" src={ph.voiceUrl} aria-label={`Voice note from ${ph.guest_name}`} />}
          <div className="lb-foot">
            <p className="muted">
              <b>{ph.guest_name}</b> · {p.eventName(ph.event)}
              {ph.location ? ` · ${ph.location}` : ''} ·{' '}
              {new Date(ph.taken_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
            </p>
            <span className="tiny muted">
              {p.index + 1} / {p.photos.length}
            </span>
            <a className="btn btn-outline" href={`${ph.url}&download=${encodeURIComponent(name)}`}>
              <DownloadIcon /> Save
            </a>
          </div>
        </figcaption>
        <button ref={closeRef} className="lb-close" aria-label="Close" onClick={p.onClose}>
          ×
        </button>
      </figure>
    </div>
  )
}

function Locked({ settings, events, email }: { settings: Settings; events: EventRow[]; email: string }) {
  const [tally, setTally] = useState<{ event: string; photos: number; guests: number }[]>([])
  useEffect(() => {
    supabase.rpc('photo_tally').then(({ data }) => setTally((data as typeof tally) ?? []))
  }, [])
  const rows = events
    .filter((e) => !e.always_visible)
    .map((e) => ({ ...e, ...(tally.find((t) => t.event === e.slug) ?? { photos: 0, guests: 0 }) }))
  const max = Math.max(1, ...rows.map((r) => r.photos))
  return (
    <main className="screen dark">
      <div className="screen-body stagger">
        <div className="tray" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className="tray-print" style={{ animationDelay: `${i * 1.3}s` }} />
          ))}
        </div>
        <p className="eyebrow">{settings.title}</p>
        <h1>Still developing…</h1>
        <p className="muted">
          The photos come out of the darkroom on{' '}
          {new Date(settings.unlock_at).toLocaleString('en-IN', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST.
        </p>
        <Countdown to={settings.unlock_at} />
        <div className="tally">
          <p className="tally-title">On the roll so far</p>
          {rows.map((r) => (
            <div key={r.slug}>
              <div className="tally-row">
                <span>{r.name}</span>
                <span className="muted">
                  {r.photos} photo{r.photos === 1 ? '' : 's'} · {r.guests} guest{r.guests === 1 ? '' : 's'}
                </span>
              </div>
              <div className="bar">
                <div style={{ width: `${(r.photos / max) * 100}%` }} />
              </div>
            </div>
          ))}
          <p className="tiny muted">Counts only. Nobody sees a photo before the unlock.</p>
        </div>
        <p className="tiny muted push">
          Signed in as {email} ·{' '}
          <button className="linklike" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </p>
      </div>
    </main>
  )
}

function fileName(p: Photo, event: string) {
  const t = new Date(p.taken_at)
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}_${pad(t.getHours())}${pad(t.getMinutes())}${pad(t.getSeconds())}`
  const guest = p.guest_name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 30) || 'guest'
  return `${event}/${stamp}_${guest}_${p.id.slice(0, 6)}.jpg`
}

function csv(v: string) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
