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

/*
 * Storage on the phone. Three things here keep a shot from ever being lost before it is sent:
 * - Photos are stored as raw bytes, not as Blobs. Private tabs on iPhone (Safari, and Chrome,
 *   which runs on Safari's engine there) refuse to store a Blob and fail the whole save.
 * - One shared connection, closed when another tab needs to upgrade, and a time limit on
 *   opening, so a tab left open from an older version can't stall this one.
 * - If the phone's storage refuses anyway, the shot is held in memory and still sent.
 */
let dbp: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp
  dbp = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no storage'))
    const timer = setTimeout(() => reject(new Error('storage blocked')), 4000)
    const req = indexedDB.open(DB, 4)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(VOICES)) db.createObjectStore(VOICES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(FRAMES)) db.createObjectStore(FRAMES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(COPIES)) db.createObjectStore(COPIES, { keyPath: 'id' })
    }
    req.onsuccess = () => {
      clearTimeout(timer)
      const db = req.result
      db.onversionchange = () => {
        db.close()
        dbp = null
      }
      db.onclose = () => {
        dbp = null
      }
      resolve(db)
    }
    req.onerror = () => {
      clearTimeout(timer)
      reject(req.error)
    }
  })
  dbp.catch(() => {
    dbp = null
  })
  return dbp
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const req = fn(t.objectStore(store))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error ?? new Error('save aborted'))
  })
}

type Packed = { __bytes: ArrayBuffer; type: string }
const isPacked = (v: unknown): v is Packed => !!v && typeof v === 'object' && '__bytes' in (v as object)

/** Swaps the Blob field for its bytes before storing. */
async function pack<T extends { id: string }>(o: T, key: keyof T): Promise<T> {
  const b = o[key] as unknown
  if (!(b instanceof Blob)) return o
  return { ...o, [key]: { __bytes: await b.arrayBuffer(), type: b.type } as Packed }
}
/** Turns stored bytes back into a Blob (older entries are already Blobs). */
function unpack<T>(o: T, key: keyof T): T {
  const v = o[key] as unknown
  return isPacked(v) ? { ...o, [key]: new Blob([v.__bytes], { type: v.type }) } : o
}

const mem = new Map<string, Map<string, unknown>>()
const memOf = (store: string) => {
  if (!mem.has(store)) mem.set(store, new Map())
  return mem.get(store)!
}

async function putRow<T extends { id: string }>(store: string, row: T, key: keyof T) {
  try {
    const packed = await pack(row, key)
    await tx(store, 'readwrite', (st) => st.put(packed))
    memOf(store).delete(row.id)
  } catch {
    memOf(store).set(row.id, row) // still sent while this page is open
  }
}
async function allRows<T extends { id: string }>(store: string, key: keyof T): Promise<T[]> {
  let rows: T[] = []
  try {
    rows = (await tx<T[]>(store, 'readonly', (st) => st.getAll())).map((r) => unpack(r, key))
  } catch {
    /* storage unavailable: memory only */
  }
  const extra = [...memOf(store).values()] as T[]
  const seen = new Set(rows.map((r) => r.id))
  return rows.concat(extra.filter((r) => !seen.has(r.id)))
}
async function deleteRow(store: string, id: string) {
  memOf(store).delete(id)
  try {
    await tx(store, 'readwrite', (st) => st.delete(id))
  } catch {
    /* nothing stored there */
  }
}

export const putShot = (s: PendingShot) => putRow(STORE, s, 'blob')
export const deleteShot = (id: string) => deleteRow(STORE, id)
export const allShots = () => allRows<PendingShot>(STORE, 'blob')
export const putVoice = (v: PendingVoice) => putRow(VOICES, v, 'blob')
const deleteVoice = (id: string) => deleteRow(VOICES, id)
export const allVoices = () => allRows<PendingVoice>(VOICES, 'blob')

/**
 * A frame this guest can still write on: a small thumbnail kept on the phone,
 * so the note option survives a refresh and is still there once the roll is full.
 */
export type NoteFrame = { id: string; event: string; number: number; thumb: Blob; at: number }
export const putFrame = (f: NoteFrame) => putRow(FRAMES, f, 'thumb')
export const deleteFrame = (id: string) => deleteRow(FRAMES, id)
export const allFrames = () => allRows<NoteFrame>(FRAMES, 'thumb')

/**
 * The guest's own full-size copy of each photo, kept on the phone after it is sent,
 * so they can save it to their gallery whenever they like.
 */
export type KeptCopy = { id: string; event: string; number: number; blob: Blob; at: number }
export const putCopy = (c: KeptCopy) => putRow(COPIES, c, 'blob')
export const allCopies = () => allRows<KeptCopy>(COPIES, 'blob')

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
