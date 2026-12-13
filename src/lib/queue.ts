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

const DB = 'disposable-camera'
const STORE = 'pending'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const req = fn(t.objectStore(STORE))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error)
  })
}

export const putShot = (s: PendingShot) => tx('readwrite', (st) => st.put(s))
export const deleteShot = (id: string) => tx('readwrite', (st) => st.delete(id))
export const allShots = () => tx<PendingShot[]>('readonly', (st) => st.getAll())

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
