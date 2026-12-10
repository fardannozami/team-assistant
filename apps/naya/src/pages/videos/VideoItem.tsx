import { useEffect, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { formatBytes, formatDateTime, formatRelative } from '../../format.ts'
import { Markdown } from '../../markdown.tsx'
import { describeFailure } from '../../request-state.ts'
import { KINDS, PLATFORMS, PLATFORMS_OF, POST_STATUS, postOf, STATUS, type Platform, type Video } from './video-model.ts'

/** The MP4 or JPEG needs the sign-in header, so it is fetched as a blob instead of a plain src. */
function useContentFile(id: string, enabled: boolean) {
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

/** A reel's player, or a blog's cover / a post's image, with its download. */
function ContentFile({ video }: { video: Video }) {
  const file = useContentFile(video.id, true)
  const { ext, label } = KINDS[video.kind].file
  if (file.error) return <p className="form-error" role="alert">{file.error}</p>
  if (!file.url) return <p className="muted">Memuat {label}…</p>
  return <div className={`video-player${video.kind === 'reel' ? '' : ` content-image content-image-${video.kind}`}`}>
    {video.kind === 'reel' ? <video src={file.url} controls playsInline preload="metadata"/> : <img src={file.url} alt={video.title ?? video.topic}/>}
    <a className="secondary-button" href={file.url} download={`${video.kind}-${video.id.slice(0, 8)}.${ext}`}>Unduh {ext.toUpperCase()}</a>
  </div>
}

/** Text with a copy button: a caption, a post's caption and hashtags, or a blog's Markdown. */
function CopyText({ id, label, text, copyLabel, rows }: { id: string; label: string; text: string; copyLabel: string; rows?: number }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError(true)
    }
  }
  return <div className="video-caption">
    <label className="field-label" htmlFor={id}>{label}</label>
    <textarea id={id} readOnly value={text} rows={rows}/>
    <button type="button" className="secondary-button" onClick={copy}>{copied ? 'Tersalin ✓' : copyLabel}</button>
    {error && <p className="form-error" role="alert">Tidak bisa menyalin; pilih teksnya lalu salin manual.</p>}
  </div>
}

/** A blog's article: rendered to read, with its Markdown to copy or download. */
function BlogArticle({ video }: { video: Video }) {
  const [source, setSource] = useState(false)
  if (!video.body) return null
  const markdown = `# ${video.title ?? video.topic}\n\n${video.body}\n`
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `blog-${video.id.slice(0, 8)}.md` })
    link.click()
    URL.revokeObjectURL(url)
  }
  return <>
    {video.caption && <p className="muted">Ringkasan (meta description): {video.caption}</p>}
    <div className="review-actions">
      <button type="button" className="chip chip-button" aria-pressed={!source} onClick={() => setSource(false)}>Baca</button>
      <button type="button" className="chip chip-button" aria-pressed={source} onClick={() => setSource(true)}>Markdown</button>
      <button type="button" className="secondary-button" onClick={download}>Unduh .md</button>
    </div>
    {source ? <CopyText id={`body-${video.id}`} label="Artikel (Markdown)" text={markdown} copyLabel="Salin Markdown" rows={16}/> : <Markdown className="task-prose content-article" text={video.body}/>}
  </>
}

/** Where finished content stands on a platform, with its link, its error, and a button to post it (again). */
function PostRow({ video, platform, canPost, onChanged }: { video: Video; platform: Platform; canPost: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const post = postOf(video, platform)
  const { name, wait, action } = PLATFORMS[platform]
  const start = async () => {
    if (post.status === 'failed' && !window.confirm(`Posting sebelumnya gagal. Pastikan konten ini belum muncul di ${name}, lalu posting lagi?`)) return
    setBusy(true)
    setError(undefined)
    const result = await apiPost(`/api/videos/${video.id}/${platform}`)
    setBusy(false)
    if (!result.ok) setError(result.message)
    else onChanged()
  }
  return <>
    {post.status === 'publishing' && <p className="muted">{wait}</p>}
    {post.status === 'published' && <p className="muted">{platform === 'wordpress' ? 'Dikirim' : 'Diposting'} ke {name} {formatRelative(post.postedAt ?? undefined)}.{post.permalink && <> <a href={post.permalink} target="_blank" rel="noopener">Buka di {name} ↗</a></>}</p>}
    {post.status === 'failed' && post.error && <p className="form-error">{name}: {post.error}</p>}
    {canPost && (post.status === null || post.status === 'failed') && <div><button type="button" className="secondary-button" disabled={busy} onClick={start}>{post.status === 'failed' ? `Coba ${action.toLowerCase()} lagi ke ${name}` : `${action} ke ${name}`}</button></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </>
}

/** `canPost`: per platform, whether an account is connected and the server can post there. */
export function VideoItem({ video, canPost, onChanged }: { video: Video; canPost: Record<Platform, boolean>; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const status = STATUS[video.status]
  const kind = KINDS[video.kind]
  // A blog can go to WordPress; reels and posts to Instagram and Facebook.
  const platforms = PLATFORMS_OF[video.kind]
  const publishing = platforms.some((platform) => postOf(video, platform).status === 'publishing')
  const postText = [video.caption, video.hashtags].filter(Boolean).join('\n\n')

  const remove = async () => {
    if (!window.confirm(`Hapus ${kind.label.toLowerCase()} ini?`)) return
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
        <p className="eyebrow">{kind.label.toUpperCase()}{video.kind === 'reel' ? ` · ${video.durationSec} DETIK${video.voiceover ? '' : ' · TANPA SUARA'}` : ''} · {(video.createdBy ?? 'TANPA NAMA').toUpperCase()} · {formatRelative(video.createdAt).toUpperCase()}</p>
        <h2>{video.title ?? video.topic}</h2>
        {video.title && <p className="muted">Topik: {video.topic}</p>}
        {video.notes && <p className="muted">Catatan: {video.notes}</p>}
      </div>
      <div className="review-actions">
        <span className={`badge ${status.tone}`}>{status.label}</span>
        {platforms.map((platform) => {
          const status = postOf(video, platform).status
          return status && <span key={platform} className={`badge ${POST_STATUS[status].tone}`}>{POST_STATUS[status].label(PLATFORMS[platform].name)}</span>
        })}
      </div>
    </div>
    {video.status === 'running' && <p className="muted">{video.kind === 'reel' && video.voiceover ? 'Claude Code sedang menulis naskah, membuat voiceover, dan merender' : kind.running} sejak {formatDateTime(video.startedAt ?? undefined)}. Biasanya {video.kind === 'reel' ? '5–20' : '2–10'} menit.</p>}
    {video.status === 'queued' && <p className="muted">Menunggu giliran. Worker mengambil satu konten setiap kali, dicek tiap menit.</p>}
    {video.status === 'failed' && video.error && <p className="form-error">{video.error}</p>}
    {video.status === 'done' && <>
      {/* An image is small, so it shows right away; a reel waits for Putar. */}
      {video.kind !== 'reel' || open ? <ContentFile video={video}/> : <button type="button" className="primary-button" onClick={() => setOpen(true)}>Putar{video.fileBytes ? ` (${formatBytes(video.fileBytes)})` : ''}</button>}
      {video.kind === 'blog' && <BlogArticle video={video}/>}
      {video.kind === 'reel' && video.caption && <CopyText id={`caption-${video.id}`} label="Caption untuk Reels" text={video.caption} copyLabel="Salin caption"/>}
      {video.kind === 'post' && postText && <CopyText id={`caption-${video.id}`} label="Caption dan hashtag" text={postText} copyLabel="Salin caption + hashtag" rows={8}/>}
      {platforms.map((platform) => <PostRow key={platform} video={video} platform={platform} canPost={canPost[platform]} onChanged={onChanged}/>)}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {video.status !== 'running' && !publishing && <div><button type="button" className="secondary-button bad" disabled={busy} onClick={remove}>Hapus</button></div>}
  </article>
}
