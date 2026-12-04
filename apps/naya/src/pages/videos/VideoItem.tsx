import { useEffect, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { formatBytes, formatDateTime, formatRelative } from '../../format.ts'
import { describeFailure } from '../../request-state.ts'
import { INSTAGRAM_STATUS, STATUS, type Video } from './video-model.ts'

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

/** `canPost`: an Instagram account is connected and the server can serve the MP4 to Meta. */
export function VideoItem({ video, canPost, onChanged }: { video: Video; canPost: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const status = STATUS[video.status]
  const instagram = video.instagramStatus ? INSTAGRAM_STATUS[video.instagramStatus] : undefined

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
  const postToInstagram = async () => {
    if (video.instagramStatus === 'failed' && !window.confirm('Posting sebelumnya gagal. Pastikan video ini belum muncul di Instagram, lalu posting lagi?')) return
    setBusy(true)
    setError(undefined)
    const result = await apiPost(`/api/videos/${video.id}/instagram`)
    setBusy(false)
    if (!result.ok) setError(result.message)
    else onChanged()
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
      <div className="review-actions">
        <span className={`badge ${status.tone}`}>{status.label}</span>
        {instagram && <span className={`badge ${instagram.tone}`}>{instagram.label}</span>}
      </div>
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
      {video.instagramStatus === 'publishing' && <p className="muted">Instagram sedang mengambil dan memproses video. Biasanya 1–5 menit.</p>}
      {video.instagramStatus === 'published' && <p className="muted">Diposting ke Instagram {formatRelative(video.instagramPostedAt ?? undefined)}.{video.instagramPermalink && <> <a href={video.instagramPermalink} target="_blank" rel="noopener">Buka di Instagram ↗</a></>}</p>}
      {video.instagramStatus === 'failed' && video.instagramError && <p className="form-error">{video.instagramError}</p>}
      {canPost && (video.instagramStatus === null || video.instagramStatus === 'failed') && <div><button type="button" className="secondary-button" disabled={busy} onClick={postToInstagram}>{video.instagramStatus === 'failed' ? 'Coba posting lagi' : 'Posting ke Instagram'}</button></div>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {video.status !== 'running' && video.instagramStatus !== 'publishing' && <div><button type="button" className="secondary-button bad" disabled={busy} onClick={remove}>Hapus</button></div>}
  </article>
}
