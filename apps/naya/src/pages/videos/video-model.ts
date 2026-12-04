import { apiFetch } from '../../api.ts'
import { describeFailure } from '../../request-state.ts'

type VideoStatus = 'queued' | 'running' | 'done' | 'failed'
type InstagramStatus = 'publishing' | 'published' | 'failed'
export interface Video {
  id: string
  topic: string
  durationSec: number
  notes: string | null
  voiceover: boolean
  status: VideoStatus
  title: string | null
  caption: string | null
  error: string | null
  fileBytes: number | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  createdBy: string | null
  instagramStatus: InstagramStatus | null
  instagramPermalink: string | null
  instagramError: string | null
  instagramPostedAt: string | null
}

export const DURATIONS = [15, 30, 60] as const
export const STATUS: Record<VideoStatus, { label: string; tone: string }> = {
  queued: { label: 'Antre', tone: 'muted' },
  running: { label: 'Sedang dibuat', tone: 'info' },
  done: { label: 'Selesai', tone: 'good' },
  failed: { label: 'Gagal', tone: 'bad' },
}
export const INSTAGRAM_STATUS: Record<InstagramStatus, { label: string; tone: string }> = {
  publishing: { label: 'Memposting ke Instagram', tone: 'info' },
  published: { label: 'Di Instagram', tone: 'good' },
  failed: { label: 'Gagal ke Instagram', tone: 'bad' },
}

export type VoiceProvider = 'edge' | 'gemini' | 'google' | 'elevenlabs' | 'heygen'
type KeyedProvider = Exclude<VoiceProvider, 'edge'>
export interface VideoSettings {
  voiceProvider: VoiceProvider
  voiceGender: 'female' | 'male'
  keys: Record<KeyedProvider, { configured: boolean; hint: string | null }>
  /** `available`: the server can serve the MP4 to Meta (API_PUBLIC_URL is set). */
  instagram: { connected: boolean; username: string | null; hint: string | null; autoPost: boolean; available: boolean }
  updatedAt: string | null
  updatedBy: string | null
}

export const PROVIDERS: Record<VoiceProvider, { name: string; about: string; keyField?: string; keyUrl?: string }> = {
  edge: { name: 'Edge TTS (gratis)', about: 'Suara neural Microsoft Edge (Gadis / Ardi). Gratis dan tanpa key, tetapi layanan tidak resmi: bisa berubah sewaktu-waktu.' },
  gemini: { name: 'Gemini TTS', about: 'Suara Gemini (Kore / Puck), lebih natural dari Edge. Memakai API key Gemini di Pengaturan › AI dashboard, jadi tidak perlu key baru; kuota gratisnya dipakai bersama fitur AI lain, dan di free tier datanya dipakai Google.' },
  google: { name: 'Google Cloud TTS', about: 'Suara WaveNet bahasa Indonesia. Ada kuota gratis tiap bulan, cukup untuk ratusan reel; akun Google Cloud perlu billing aktif. Aktifkan Cloud Text-to-Speech API, lalu buat API key.', keyField: 'googleApiKey', keyUrl: 'https://console.cloud.google.com/apis/credentials' },
  elevenlabs: { name: 'ElevenLabs', about: 'Kualitas suara terbaik (model multilingual). Paket gratis tidak boleh untuk konten komersial; pakai paket Starter ke atas untuk konten bisnis.', keyField: 'elevenlabsApiKey', keyUrl: 'https://elevenlabs.io/app/settings/api-keys' },
  heygen: { name: 'HeyGen', about: 'TTS HeyGen lewat skill media-use. Biaya masuk ke kredit API akun HeyGen Anda.', keyField: 'heygenApiKey', keyUrl: 'https://platform.heygen.com/api-keys' },
}

/** Whether the chosen provider can voice a reel now: Edge needs no key, the others need theirs. */
export const voiceReady = (settings: VideoSettings) => settings.voiceProvider === 'edge' || settings.keys[settings.voiceProvider].configured

/** PUT/DELETE with a JSON answer; apiPost only posts. */
export async function send<T>(method: 'PUT' | 'DELETE', path: string, body?: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const response = await apiFetch(path, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
    const data = await response.json().catch(() => undefined) as (T & { error?: string }) | undefined
    if (!response.ok || !data) return { ok: false, message: describeFailure(response.status, data?.error) }
    return { ok: true, data }
  } catch {
    return { ok: false, message: describeFailure(undefined) }
  }
}
