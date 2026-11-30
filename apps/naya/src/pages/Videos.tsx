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
        <p className="eyebrow">{video.durationSec} DETIK · {(video.createdBy ?? 'TANPA NAMA').toUpperCase()} · {formatRelative(video.createdAt).toUpperCase()}</p>
        <h2>{video.title ?? video.topic}</h2>
        {video.title && <p className="muted">Topik: {video.topic}</p>}
        {video.notes && <p className="muted">Catatan: {video.notes}</p>}
      </div>
      <span className={`badge ${status.tone}`}>{status.label}</span>
    </div>
    {video.status === 'running' && <p className="muted">Claude Code sedang menulis naskah, membuat voiceover, dan merender sejak {formatDateTime(video.startedAt ?? undefined)}. Biasanya 5–20 menit.</p>}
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

export function Videos() {
  const list = usePolling<{ videos: Video[]; fetchedAt: string }>('/api/videos', 10_000)
  const [topic, setTopic] = useState('')
  const [durationSec, setDurationSec] = useState<typeof DURATIONS[number]>(30)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setMessage(undefined)
    const result = await apiPost<{ id: string }>('/api/videos', { topic, durationSec, ...(notes.trim() ? { notes } : {}) })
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

  return <><PageTitle eyebrow="CLAUDE CODE × HYPERFRAMES" title="Video Reels">Tulis topiknya, Claude Code membuat naskah, voiceover bahasa Indonesia, caption, dan animasi 9:16 siap upload ke Instagram Reels atau TikTok.</PageTitle>
    <section className="card video-form-card" aria-labelledby="video-form-title">
      <h2 id="video-form-title">Buat video baru</h2>
      <form className="instruction-form" onSubmit={submit}>
        <label className="field-label" htmlFor="video-topic">Topik</label>
        <textarea id="video-topic" value={topic} onChange={(event) => setTopic(event.target.value)} minLength={3} maxLength={500} placeholder="mis. 3 cara UMKM memakai AI untuk balas chat pelanggan" required autoFocus/>
        <label className="select-label">Durasi <select value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value) as typeof durationSec)}>{DURATIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} detik</option>)}</select></label>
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
