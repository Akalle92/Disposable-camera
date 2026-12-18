import { supabase } from './supabase'

/**
 * Shots are saved on the phone first, then uploaded in the background.
 * Venue Wi-Fi and signal are often poor, so nothing is lost if a send fails.
 */
export type PendingShot = {
  id: string
  blob: Blob
  guest_name: string
  event: string
  location: string | null
  note: string | null
  taken_at: string
  reserved?: boolean // row exists on the server
  held?: boolean // left from older versions, which waited for a note
}

/** A voice note waiting to be sent. Its id is the shot's id. */
export type PendingVoice = {
  id: string
  event: string
  blob: Blob
  ext: 'webm' | 'm4a' | 'ogg'
  seconds: number
}

const DB = 'disposable-camera'
const STORE = 'pending'
const VOICES = 'voices'
const FRAMES = 'frames'
const COPIES = 'copies'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 4)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(VOICES)) db.createObjectStore(VOICES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(FRAMES)) db.createObjectStore(FRAMES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(COPIES)) db.createObjectStore(COPIES, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const req = fn(t.objectStore(store))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error)
  })
}

export const putShot = (s: PendingShot) => tx(STORE, 'readwrite', (st) => st.put(s))
export const deleteShot = (id: string) => tx(STORE, 'readwrite', (st) => st.delete(id))
export const allShots = () => tx<PendingShot[]>(STORE, 'readonly', (st) => st.getAll())
export const putVoice = (v: PendingVoice) => tx(VOICES, 'readwrite', (st) => st.put(v))
const deleteVoice = (id: string) => tx(VOICES, 'readwrite', (st) => st.delete(id))
export const allVoices = () => tx<PendingVoice[]>(VOICES, 'readonly', (st) => st.getAll())

/**
 * A frame this guest can still write on: a small thumbnail kept on the phone,
 * so the note option survives a refresh and is still there once the roll is full.
 */
export type NoteFrame = { id: string; event: string; number: number; thumb: Blob; at: number }
export const putFrame = (f: NoteFrame) => tx(FRAMES, 'readwrite', (st) => st.put(f))
export const deleteFrame = (id: string) => tx(FRAMES, 'readwrite', (st) => st.delete(id))
export const allFrames = () => tx<NoteFrame[]>(FRAMES, 'readonly', (st) => st.getAll())

/**
 * The guest's own full-size copy of each photo, kept on the phone after it is sent,
 * so they can save it to their gallery whenever they like.
 */
export type KeptCopy = { id: string; event: string; number: number; blob: Blob; at: number }
export const putCopy = (c: KeptCopy) => tx(COPIES, 'readwrite', (st) => st.put(c))
export const allCopies = () => tx<KeptCopy[]>(COPIES, 'readonly', (st) => st.getAll())

const VOICE_TYPES = { webm: 'audio/webm', m4a: 'audio/mp4', ogg: 'audio/ogg' } as const

/** Sends one voice note, once its shot is on the server. */
async function sendVoice(v: PendingVoice): Promise<SendResult> {
  const path = `${v.event}/${v.id}.${v.ext}`
  const up = await supabase.storage.from('voices').upload(path, v.blob, {
    contentType: VOICE_TYPES[v.ext],
    upsert: false,
  })
  if (up.error && !/exists|duplicate/i.test(up.error.message)) {
    // Refused (its shot never made it, or it already has one): drop it rather than block the queue.
    if (/security|policy|unauthori[sz]ed|403/i.test(up.error.message)) return 'sent'
    return 'retry'
  }
  const r = await supabase.rpc('set_photo_voice', { photo_id: v.id, path, secs: Math.round(v.seconds) })
  if (r.error) return 'retry'
  return 'sent'
}

export type SendResult = 'sent' | 'limit' | 'retry'

async function sendOne(s: PendingShot): Promise<SendResult> {
  if (!s.reserved) {
    const { error } = await supabase.from('photos').insert({
      id: s.id,
      guest_name: s.guest_name,
      event: s.event,
      location: s.location,
      note: s.note,
      storage_path: `${s.event}/${s.id}.jpg`, // the server sets this too
      taken_at: s.taken_at,
    })
    if (error) {
      if (error.message.includes('SHOT_LIMIT_REACHED')) return 'limit'
      if (error.code !== '23505') return 'retry' // 23505: already reserved on an earlier try
    }
    // The guest may have added a note while this was sending.
    const cur = (await allShots()).find((x) => x.id === s.id) ?? s
    await putShot({ ...cur, reserved: true })
    if (cur.note && cur.note !== s.note) await supabase.rpc('set_photo_note', { photo_id: s.id, n: cur.note })
  }
  const path = `${s.event}/${s.id}.jpg`
  const up = await supabase.storage.from('photos').upload(path, s.blob, {
    contentType: 'image/jpeg',
    upsert: false,
  })
  if (up.error && !/exists|duplicate/i.test(up.error.message)) return 'retry'
  const c = await supabase.rpc('confirm_photo', { photo_id: s.id })
  if (c.error) return 'retry'
  return 'sent'
}

let running: Promise<void> | null = null

/** Sends everything waiting on this phone. Safe to call often. */
export function flushQueue(onChange?: () => void): Promise<void> {
  if (running) return running
  running = (async () => {
    try {
      const shots = (await allShots()).sort((a, b) => a.taken_at.localeCompare(b.taken_at))
      for (const s of shots) {
        if (s.held) continue
        let r: SendResult
        try {
          r = await sendOne(s)
        } catch {
          r = 'retry'
        }
        if (r === 'retry') break // offline: try again later, keep order
        await deleteShot(s.id)
        onChange?.()
      }
      // Voice notes go once their shot has left the phone.
      const waiting = new Set((await allShots()).map((s) => s.id))
      for (const v of await allVoices()) {
        if (waiting.has(v.id)) continue
        let r: SendResult
        try {
          r = await sendVoice(v)
        } catch {
          r = 'retry'
        }
        if (r === 'retry') break
        await deleteVoice(v.id)
        onChange?.()
      }
    } finally {
      running = null
    }
  })()
  return running
}

/** Shots left over from a closed page are sent without a note. */
export async function releaseHeld() {
  for (const s of await allShots()) if (s.held) await putShot({ ...s, held: false })
}
