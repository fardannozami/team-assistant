import { apiFetch } from '../../api.ts'
import { describeFailure } from '../../request-state.ts'

type VideoStatus = 'queued' | 'running' | 'done' | 'failed'
type PostStatus = 'publishing' | 'published' | 'failed'
export type Platform = 'instagram' | 'facebook' | 'wordpress'
export type ContentKind = 'blog' | 'post' | 'reel'
export interface Video {
  id: string
  kind: ContentKind
  topic: string
  durationSec: number
  notes: string | null
  voiceover: boolean
  status: VideoStatus
  title: string | null
  /** A reel's caption (hashtags included), a post's caption, or a blog's summary. */
  caption: string | null
  /** A blog's article in Markdown. */
  body: string | null
  /** A post's hashtags. */
  hashtags: string | null
  error: string | null
  fileBytes: number | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  createdBy: string | null
  instagramStatus: PostStatus | null
  instagramPermalink: string | null
  instagramError: string | null
  instagramPostedAt: string | null
  facebookStatus: PostStatus | null
  facebookPermalink: string | null
  facebookError: string | null
  facebookPostedAt: string | null
  wordpressStatus: PostStatus | null
  wordpressPermalink: string | null
  wordpressError: string | null
  wordpressPostedAt: string | null
}

/** What the Konten page makes; `file` is what the worker uploads. */
export const KINDS: Record<ContentKind, { label: string; tab: string; about: string; placeholder: string; file: { ext: string; label: string }; running: string; submit: string }> = {
  blog: { label: 'Blog', tab: '📝 Blog', about: 'Artikel bahasa Indonesia 600–1200 kata dalam Markdown, dengan gambar sampul 1200×630.', placeholder: 'mis. Cara UMKM memilih aplikasi kasir yang tepat', file: { ext: 'jpg', label: 'gambar sampul' }, running: 'Claude Code sedang menulis artikel dan mendesain gambar sampul', submit: 'Buat artikel' },
  post: { label: 'Post sosmed', tab: '🖼️ Post sosmed', about: 'Gambar feed 1080×1350 (4:5) dengan caption dan hashtag, siap diposting ke Instagram dan Facebook.', placeholder: 'mis. Promo akhir tahun: diskon 20% paket website', file: { ext: 'jpg', label: 'gambar' }, running: 'Claude Code sedang menulis caption dan mendesain gambar', submit: 'Buat post' },
  reel: { label: 'Reels', tab: '🎬 Reels', about: 'Video 9:16 dengan naskah, voiceover bahasa Indonesia (atau teks kinetik tanpa suara), dan caption.', placeholder: 'mis. 3 cara UMKM memakai AI untuk balas chat pelanggan', file: { ext: 'mp4', label: 'video' }, running: 'Claude Code sedang menulis naskah dan merender', submit: 'Buat video' },
}

export const DURATIONS = [15, 30, 60] as const
export const STATUS: Record<VideoStatus, { label: string; tone: string }> = {
  queued: { label: 'Antre', tone: 'muted' },
  running: { label: 'Sedang dibuat', tone: 'info' },
  done: { label: 'Selesai', tone: 'good' },
  failed: { label: 'Gagal', tone: 'bad' },
}
export const POST_STATUS: Record<PostStatus, { label: (name: string) => string; tone: string }> = {
  publishing: { label: (name) => `Memposting ke ${name}`, tone: 'info' },
  published: { label: (name) => `Di ${name}`, tone: 'good' },
  failed: { label: (name) => `Gagal ke ${name}`, tone: 'bad' },
}

/** Content's state on a platform, read from its per-platform fields. */
export function postOf(video: Video, platform: Platform) {
  return { status: video[`${platform}Status`], permalink: video[`${platform}Permalink`], error: video[`${platform}Error`], postedAt: video[`${platform}PostedAt`] }
}

/** Where each kind can go: posts and reels to the social platforms, a blog to WordPress. */
export const PLATFORMS_OF: Record<ContentKind, Platform[]> = { blog: ['wordpress'], post: ['instagram', 'facebook'], reel: ['instagram', 'facebook'] }

const DOCS = 'https://developers.facebook.com/docs'
/** What each platform needs, for the settings cards and the content's buttons. `action`: the button's verb. */
export const PLATFORMS: Record<Platform, { name: string; tokenLabel: string; about: string; docs: string; wait: string; action: string }> = {
  instagram: {
    name: 'Instagram',
    tokenLabel: 'Access token Instagram',
    about: 'Butuh akun Instagram profesional (Bisnis atau Kreator) dan access token jangka panjang dari aplikasi Meta dengan izin instagram_business_content_publish. Token diperpanjang otomatis setiap kali memposting.',
    docs: `${DOCS}/instagram-platform/instagram-api-with-instagram-login/get-started`,
    wait: 'Instagram sedang mengambil dan memproses konten. Biasanya 1–5 menit.',
    action: 'Posting',
  },
  facebook: {
    name: 'Facebook',
    tokenLabel: 'Page access token',
    about: 'Post dan Reels diposting ke Page Facebook. Butuh Page access token (bukan token akun pribadi) dari aplikasi Meta dengan izin pages_show_list, pages_read_engagement dan pages_manage_posts. Page token dari user token jangka panjang tidak kedaluwarsa.',
    docs: `${DOCS}/video-api/guides/reels-publishing`,
    wait: 'Konten sedang diunggah dan diproses Facebook. Biasanya 1–5 menit.',
    action: 'Posting',
  },
  wordpress: {
    name: 'WordPress',
    tokenLabel: 'Application Password',
    about: 'Artikel blog dikirim ke situs WordPress lewat REST API: gambar sampul jadi featured image, ringkasan jadi excerpt. Butuh akun Author, Editor, atau Administrator dan Application Password-nya (Pengguna › Profil › Application Passwords), bukan password login. Situs harus HTTPS.',
    docs: 'https://make.wordpress.org/core/2020/11/05/application-passwords-integration-guide/',
    wait: 'Gambar sampul dan artikel sedang dikirim ke WordPress. Biasanya kurang dari 1 menit.',
    action: 'Kirim',
  },
}

export type VoiceProvider = 'edge' | 'gemini' | 'google' | 'elevenlabs' | 'heygen'
type KeyedProvider = Exclude<VoiceProvider, 'edge'>
export interface VideoSettings {
  voiceProvider: VoiceProvider
  voiceGender: 'female' | 'male'
  keys: Record<KeyedProvider, { configured: boolean; hint: string | null }>
  /** `account`: the Instagram username or the Page's name. `available`: the server can post there (Instagram needs API_PUBLIC_URL). */
  instagram: PostingAccount
  facebook: PostingAccount
  /** `account`: the site's name. `postStatus`: whether a blog lands as a draft or is published right away. */
  wordpress: PostingAccount & { url: string | null; username: string | null; postStatus: 'draft' | 'publish' }
  updatedAt: string | null
  updatedBy: string | null
}

export interface PostingAccount { connected: boolean; account: string | null; hint: string | null; autoPost: boolean; available: boolean }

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
