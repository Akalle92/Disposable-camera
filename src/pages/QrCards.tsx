import { MustardField } from '../art'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { loadConfig, type EventRow, type Settings } from '../lib/supabase'
import { APP_NAME } from '../lib/brand'

type Card = { event: EventRow; location: string; url: string; svg: string }

export default function QrCards() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [events, setEvents] = useState<EventRow[]>([])
  const [base, setBase] = useState(window.location.origin + import.meta.env.BASE_URL)
  const [chosen, setChosen] = useState<string[]>(['mehendi', 'wedding', 'reception'])
  const [locations, setLocations] = useState('Entrance\nBar\nDance floor\nDining')
  const [cards, setCards] = useState<Card[]>([])

  useEffect(() => {
    loadConfig().then((c) => {
      setSettings(c.settings)
      setEvents(c.events)
    })
  }, [])

  useEffect(() => {
    const locs = locations.split('\n').map((l) => l.trim()).filter(Boolean)
    const list = events
      .filter((e) => chosen.includes(e.slug))
      .flatMap((event) => (locs.length ? locs : ['']).map((location) => ({ event, location })))
    Promise.all(
      list.map(async ({ event, location }) => {
        const u = new URL(base.endsWith('/') ? base : base + '/')
        u.searchParams.set('e', event.slug)
        if (location) u.searchParams.set('loc', location)
        const url = u.toString()
        const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#3a1020', light: '#0000' } })
        return { event, location, url, svg }
      }),
    ).then(setCards)
  }, [events, chosen, locations, base])

  return (
    <main className="qr-page">
      <section className="qr-form no-print">
        <h1>Printable QR cards</h1>
        <p className="muted">
          One card per event and spot. Each card opens the camera already set to that event, and records where the card
          was. Print on card stock, four to an A4 page.
        </p>
        <label htmlFor="base">Camera web address</label>
        <input id="base" value={base} onChange={(e) => setBase(e.target.value)} />
        <fieldset>
          <legend>Events</legend>
          {events.map((e) => (
            <label key={e.slug} className="inline">
              <input
                type="checkbox"
                checked={chosen.includes(e.slug)}
                onChange={(ev) => setChosen((c) => (ev.target.checked ? [...c, e.slug] : c.filter((s) => s !== e.slug)))}
              />
              <span>{e.name}</span>
            </label>
          ))}
        </fieldset>
        <label htmlFor="locs">Spots, one per line</label>
        <textarea id="locs" rows={5} value={locations} onChange={(e) => setLocations(e.target.value)} />
        <button className="btn" onClick={() => window.print()} disabled={!cards.length}>
          Print {cards.length} cards
        </button>
      </section>

      <section className="qr-sheet">
        {cards.map((c) => (
          <article className="qr-card" key={c.url}>
            <p className="eyebrow">{APP_NAME}</p>
            <h2 className="filmi">{c.event.name}</h2>
            <div className="qr" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <p className="qr-cta">Scan to take photos for Gauri &amp; Adi</p>
            <p className="qr-small">
              {settings?.shot_limit} photos each · keep a copy · add a note if you like
            </p>
            {c.location && <p className="qr-loc">{c.location}</p>}
            <MustardField />
          </article>
        ))}
      </section>
    </main>
  )
}
