import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configured = Boolean(url && key)

export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export type Settings = { title: string; shot_limit: number; unlock_at: string }
export type EventRow = { slug: string; name: string; sort: number; always_visible: boolean }
export type Photo = {
  id: string
  guest_name: string
  event: string
  location: string | null
  note: string | null
  storage_path: string
  taken_at: string
  voice_path: string | null
  voice_seconds: number | null
}

export async function loadConfig(): Promise<{ settings: Settings; events: EventRow[] }> {
  const [s, e] = await Promise.all([
    supabase.from('settings').select('title, shot_limit, unlock_at').single(),
    supabase.from('events').select('slug, name, sort, always_visible').order('sort'),
  ])
  if (s.error) throw s.error
  if (e.error) throw e.error
  return { settings: s.data as Settings, events: e.data as EventRow[] }
}

/** Guests get a silent anonymous identity, kept on this phone. */
export async function ensureGuestSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session
  const res = await supabase.auth.signInAnonymously()
  if (res.error) throw res.error
  return res.data.session
}
