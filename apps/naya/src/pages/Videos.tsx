import { useEffect, useState, type FormEvent } from 'react'
import { apiPost } from '../access.ts'
import { apiFetch } from '../api.ts'
import { formatBytes, formatDateTime, formatRelative } from '../format.ts'
import { usePolling } from '../polling.ts'
import { describeFailure } from '../request-state.ts'
import { EmptyState, LoadingState, PageTitle } from '../ui.tsx'

// Video Reels (Owner/Admin): a topic goes into a queue; video-worker on the server has Claude Code
// write and render a 9:16 reel with HyperFrames and an Indonesian voiceover, then uploads the MP4.

type VideoStatus = 'queued' | 'running' | 'done' | 'failed'
interface Video {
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
}

const DURATIONS = [15, 30, 60] as const
const STATUS: Record<VideoStatus, { label: string; tone: string }> = {
  queued: { label: 'Antre', tone: 'muted' },
  running: { label: 'Sedang dibuat', tone: 'info' },
  done: { label: 'Selesai', tone: 'good' },
  failed: { label: 'Gagal', tone: 'bad' },
}

/** The MP4 needs the sign-in header, so it is fetched as a blob instead of a plain <video src>. */
function useVideoFile(id: string, enabled: boolean) {
  const [state, setState] = useState<{ url?: string; error?: string }>({})
  useEffect(() => {
    if (!enabled) return
    let url: string | undefined
    let cancelled = false
    void (async () => {
      try {
        const response = await apiFetch(`/api/videos/${id}/file`)
        if (!response.ok) {
          const data = await response.json().catch(() => undefined) as { error?: string } | undefined
          if (!cancelled) setState({ error: describeFailure(response.status, data?.error) })
          return
        }
        url = URL.createObjectURL(await response.blob())
        if (cancelled) URL.revokeObjectURL(url)
        else setState({ url })
      } catch {
        if (!cancelled) setState({ error: describeFailure(undefined) })
      }
    })()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, enabled])
  return state
}

function VideoPlayer({ video }: { video: Video }) {
  const file = useVideoFile(video.id, true)
  if (file.error) return <p className="form-error" role="alert">{file.error}</p>
  if (!file.url) return <p className="muted">Memuat video…</p>
  return <div className="video-player">
    <video src={file.url} controls playsInline preload="metadata"/>
    <a className="secondary-button" href={file.url} download={`reel-${video.id.slice(0, 8)}.mp4`}>Unduh MP4</a>
  </div>
}

function VideoItem({ video, onChanged }: { video: Video; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const status = STATUS[video.status]

  const copyCaption = async () => {
    if (!video.caption) return
    try {
      await navigator.clipboard.writeText(video.caption)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Tidak bisa menyalin; pilih teksnya lalu salin manual.')
    }
  }
  const remove = async () => {
    if (!window.confirm('Hapus video ini?')) return
    setBusy(true)
    try {
      const response = await apiFetch(`/api/videos/${video.id}`, { method: 'DELETE' })
      const data = await response.json().catch(() => undefined) as { error?: string } | undefined
      if (!response.ok) setError(describeFailure(response.status, data?.error))
      else onChanged()
    } catch {
      setError(describeFailure(undefined))
    } finally {
      setBusy(false)
    }
  }

  return <article className="card video-item">
    <div className="video-item-head">
      <div>
        <p className="eyebrow">{video.durationSec} DETIK{video.voiceover ? '' : ' · TANPA SUARA'} · {(video.createdBy ?? 'TANPA NAMA').toUpperCase()} · {formatRelative(video.createdAt).toUpperCase()}</p>
        <h2>{video.title ?? video.topic}</h2>
        {video.title && <p className="muted">Topik: {video.topic}</p>}
        {video.notes && <p className="muted">Catatan: {video.notes}</p>}
      </div>
      <span className={`badge ${status.tone}`}>{status.label}</span>
    </div>
    {video.status === 'running' && <p className="muted">Claude Code sedang menulis naskah{video.voiceover ? ', membuat voiceover,' : ''} dan merender sejak {formatDateTime(video.startedAt ?? undefined)}. Biasanya 5–20 menit.</p>}
    {video.status === 'queued' && <p className="muted">Menunggu giliran. Worker mengambil satu video setiap kali, dicek tiap menit.</p>}
    {video.status === 'failed' && video.error && <p className="form-error">{video.error}</p>}
    {video.status === 'done' && <>
      {open ? <VideoPlayer video={video}/> : <button type="button" className="primary-button" onClick={() => setOpen(true)}>Putar{video.fileBytes ? ` (${formatBytes(video.fileBytes)})` : ''}</button>}
      {video.caption && <div className="video-caption">
        <label className="field-label" htmlFor={`caption-${video.id}`}>Caption untuk Reels</label>
        <textarea id={`caption-${video.id}`} readOnly value={video.caption}/>
        <button type="button" className="secondary-button" onClick={copyCaption}>{copied ? 'Tersalin ✓' : 'Salin caption'}</button>
      </div>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {video.status !== 'running' && <div><button type="button" className="secondary-button bad" disabled={busy} onClick={remove}>Hapus</button></div>}
  </article>
}

type VoiceProvider = 'edge' | 'gemini' | 'google' | 'elevenlabs' | 'heygen'
type KeyedProvider = Exclude<VoiceProvider, 'edge'>
interface VideoSettings {
  voiceProvider: VoiceProvider
  voiceGender: 'female' | 'male'
  keys: Record<KeyedProvider, { configured: boolean; hint: string | null }>
  updatedAt: string | null
  updatedBy: string | null
}

const PROVIDERS: Record<VoiceProvider, { name: string; about: string; keyField?: string; keyUrl?: string }> = {
  edge: { name: 'Edge TTS (gratis)', about: 'Suara neural Microsoft Edge (Gadis / Ardi). Gratis dan tanpa key, tetapi layanan tidak resmi: bisa berubah sewaktu-waktu.' },
  gemini: { name: 'Gemini TTS', about: 'Suara Gemini (Kore / Puck), lebih natural dari Edge. Memakai API key Gemini di Pengaturan › AI dashboard, jadi tidak perlu key baru; kuota gratisnya dipakai bersama fitur AI lain, dan di free tier datanya dipakai Google.' },
  google: { name: 'Google Cloud TTS', about: 'Suara WaveNet bahasa Indonesia. Ada kuota gratis tiap bulan, cukup untuk ratusan reel; akun Google Cloud perlu billing aktif. Aktifkan Cloud Text-to-Speech API, lalu buat API key.', keyField: 'googleApiKey', keyUrl: 'https://console.cloud.google.com/apis/credentials' },
  elevenlabs: { name: 'ElevenLabs', about: 'Kualitas suara terbaik (model multilingual). Paket gratis tidak boleh untuk konten komersial; pakai paket Starter ke atas untuk konten bisnis.', keyField: 'elevenlabsApiKey', keyUrl: 'https://elevenlabs.io/app/settings/api-keys' },
  heygen: { name: 'HeyGen', about: 'TTS HeyGen lewat skill media-use. Biaya masuk ke kredit API akun HeyGen Anda.', keyField: 'heygenApiKey', keyUrl: 'https://platform.heygen.com/api-keys' },
}

/** Whether the chosen provider can voice a reel now: Edge needs no key, the others need theirs. */
const voiceReady = (settings: VideoSettings) => settings.voiceProvider === 'edge' || settings.keys[settings.voiceProvider].configured

/** PUT/DELETE with a JSON answer; apiPost only posts. */
async function send<T>(method: 'PUT' | 'DELETE', path: string, body?: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const response = await apiFetch(path, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
    const data = await response.json().catch(() => undefined) as (T & { error?: string }) | undefined
    if (!response.ok || !data) return { ok: false, message: describeFailure(response.status, data?.error) }
    return { ok: true, data }
  } catch {
    return { ok: false, message: describeFailure(undefined) }
  }
}

/**
 * Who voices the reels: the provider (Edge TTS is free; the others use the workspace's own key, stored
 * encrypted by the API) and the voice. `current` is undefined while loading (or when it failed:
 * `failure`); saving hands the new state up.
 */
function VoiceSettings({ current, failure, onSaved }: { current?: VideoSettings; failure?: string; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const provider = current?.voiceProvider ?? 'edge'
  const info = PROVIDERS[provider]
  // Gemini's key belongs to the AI settings: shown here, changed there.
  const keyState = provider === 'edge' || provider === 'gemini' ? undefined : current?.keys[provider]

  const save = async (body: Record<string, unknown>, done: string) => {
    setBusy(true)
    setMessage(undefined)
    const result = await send<VideoSettings>('PUT', '/api/videos/settings', body)
    setBusy(false)
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return false }
    onSaved(result.data)
    setMessage({ ok: true, text: done })
    return true
  }
  const saveKey = async (event: FormEvent) => {
    event.preventDefault()
    if (!info.keyField) return
    if (await save({ [info.keyField]: key }, `API key ${info.name} tersimpan.`)) {
      setKey('')
      setEditing(false)
    }
  }
  const removeKey = async () => {
    if (!keyState || !window.confirm(`Hapus API key ${info.name}? Video bersuara tidak bisa dibuat dengan ${info.name} sampai key diisi lagi.`)) return
    setBusy(true)
    const result = await send<VideoSettings>('DELETE', `/api/videos/settings/keys/${provider}`)
    setBusy(false)
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return }
    onSaved(result.data)
    setMessage({ ok: true, text: `API key ${info.name} dihapus.` })
  }

  return <section className="card video-form-card" aria-labelledby="voice-title">
    <div className="video-item-head">
      <div><p className="eyebrow">PENGATURAN · VOICEOVER</p><h2 id="voice-title">Suara</h2></div>
      {current && <span className={`badge ${voiceReady(current) ? 'good' : 'unknown'}`}>{voiceReady(current) ? 'Siap' : 'Key belum diisi'}</span>}
    </div>
    {failure && <p className="form-error" role="alert">{failure}</p>}
    {current && <>
      <div className="review-actions">
        <label className="select-label">Penyedia <select value={provider} disabled={busy} onChange={(event) => { setEditing(false); setKey(''); void save({ voiceProvider: event.target.value }, 'Penyedia suara diganti.') }}>
          {(Object.keys(PROVIDERS) as VoiceProvider[]).map((value) => <option key={value} value={value}>{PROVIDERS[value].name}</option>)}
        </select></label>
        <label className="select-label">Suara <select value={current.voiceGender} disabled={busy} onChange={(event) => void save({ voiceGender: event.target.value }, 'Suara diganti.')}>
          <option value="female">Perempuan</option>
          <option value="male">Laki-laki</option>
        </select></label>
      </div>
      <p className="muted">{info.about}{info.keyUrl && <> Buat key di <a href={info.keyUrl} target="_blank" rel="noopener">{new URL(info.keyUrl).host}</a>. Key disimpan terenkripsi dan tidak pernah ditampilkan lagi.</>}</p>
      {provider === 'gemini' && <p className="muted">{current.keys.gemini.configured ? `Key Gemini dari Pengaturan › AI terpasang ····${current.keys.gemini.hint}.` : 'Pengaturan › AI di dashboard belum memakai Gemini. Pilih Gemini di sana dan isi key-nya dulu.'}</p>}
      {keyState && (editing || !keyState.configured
        ? <form className="instruction-form" onSubmit={saveKey}>
          <label className="field-label" htmlFor="voice-key">API key {info.name}</label>
          <input id="voice-key" className="text-input" type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} minLength={10} maxLength={300} required/>
          <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || key.trim().length < 10}>{busy ? 'Menyimpan…' : 'Simpan key'}</button>{keyState.configured && <button type="button" className="secondary-button" onClick={() => { setEditing(false); setKey('') }}>Batal</button>}</div>
        </form>
        : <div className="review-actions"><span className="muted">Key terpasang ····{keyState.hint}</span><button type="button" className="secondary-button" onClick={() => { setEditing(true); setMessage(undefined) }}>Ganti key</button><button type="button" className="secondary-button bad" disabled={busy} onClick={removeKey}>Hapus key</button></div>)}
      {current.updatedAt && <p className="muted">Diubah {formatRelative(current.updatedAt)}{current.updatedBy ? ` oleh ${current.updatedBy}` : ''}.</p>}
    </>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}

export function Videos() {
  const list = usePolling<{ videos: Video[]; fetchedAt: string }>('/api/videos', 10_000)
  const [topic, setTopic] = useState('')
  const [durationSec, setDurationSec] = useState<typeof DURATIONS[number]>(30)
  const [notes, setNotes] = useState('')
  const [wantsVoiceover, setWantsVoiceover] = useState(true)
  const settingsRequest = usePolling<VideoSettings>('/api/videos/settings', 0)
  const [savedSettings, setSavedSettings] = useState<VideoSettings>()
  const settings = savedSettings ?? (settingsRequest.status === 'ready' ? settingsRequest.data : undefined)
  // Without the chosen provider's key there is no voiceover: the reel is kinetic text only. While unknown, the API decides.
  const noKey = settings !== undefined && !voiceReady(settings)
  const voiceover = wantsVoiceover && !noKey
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setMessage(undefined)
    const result = await apiPost<{ id: string }>('/api/videos', { topic, durationSec, voiceover, ...(notes.trim() ? { notes } : {}) })
    setBusy(false)
    if (!result.ok) {
      setMessage({ ok: false, text: result.message })
      return
    }
    setTopic('')
    setNotes('')
    setMessage({ ok: true, text: 'Masuk antrean. Video muncul di bawah setelah selesai dirender.' })
    list.refresh()
  }

  return <><PageTitle eyebrow="CLAUDE CODE × HYPERFRAMES" title="Video Reels">Tulis topiknya, Claude Code membuat naskah, voiceover bahasa Indonesia (atau teks kinetik tanpa suara), caption, dan animasi 9:16 siap upload ke Instagram Reels atau TikTok.</PageTitle>
    <VoiceSettings current={settings} failure={settingsRequest.status === 'failed' && !savedSettings ? settingsRequest.message : undefined} onSaved={setSavedSettings}/>
    <section className="card video-form-card" aria-labelledby="video-form-title">
      <h2 id="video-form-title">Buat video baru</h2>
      <form className="instruction-form" onSubmit={submit}>
        <label className="field-label" htmlFor="video-topic">Topik</label>
        <textarea id="video-topic" value={topic} onChange={(event) => setTopic(event.target.value)} minLength={3} maxLength={500} placeholder="mis. 3 cara UMKM memakai AI untuk balas chat pelanggan" required autoFocus/>
        <label className="select-label">Durasi <select value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value) as typeof durationSec)}>{DURATIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} detik</option>)}</select></label>
        <label className="check-label"><input type="checkbox" checked={voiceover} disabled={noKey} onChange={(event) => setWantsVoiceover(event.target.checked)}/> Dengan voiceover bahasa Indonesia</label>
        {noKey ? <p className="small-note">API key {settings && PROVIDERS[settings.voiceProvider].name} belum diisi, jadi video dibuat <b>tanpa suara</b>: pesannya dibawa teks kinetik di layar. Isi key di atas, atau pilih Edge TTS (gratis), untuk video bersuara.</p>
          : !voiceover && <p className="small-note">Tanpa suara: pesannya dibawa teks kinetik di layar. Musik bisa ditambahkan saat upload ke Instagram atau TikTok.</p>}
        <label className="field-label" htmlFor="video-notes">Catatan gaya / audiens (opsional)</label>
        <textarea id="video-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} placeholder="mis. target pemilik toko online, nada santai, warna brand hijau"/>
        <button type="submit" className="primary-button" disabled={busy || topic.trim().length < 3}>{busy ? 'Mengirim…' : 'Buat video'}</button>
        {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      </form>
    </section>
    {list.status === 'pending' && <LoadingState message="Memuat daftar video…"/>}
    {list.status === 'failed' && <p className="form-error" role="alert">{list.message}</p>}
    {list.status === 'ready' && (list.data.videos.length === 0
      ? <EmptyState title="Belum ada video">Video yang Anda buat akan muncul di sini.</EmptyState>
      : <div className="video-list">{list.data.videos.map((video) => <VideoItem key={video.id} video={video} onChanged={list.refresh}/>)}</div>)}
  </>
}
