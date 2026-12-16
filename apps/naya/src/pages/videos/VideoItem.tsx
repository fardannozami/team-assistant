import { Check, Copy, Download, ExternalLink, LoaderCircle, Play, Send, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { Badge, Button, CARD_ICON, CONTROL_ICON, ConfirmDialog, Skeleton } from '../../components/ny-ui/index.ts'
import { formatBytes, formatDateTime, formatRelative } from '../../format.ts'
import { Markdown } from '../../markdown.tsx'
import { describeFailure } from '../../request-state.ts'
import { KIND_META, PLATFORM_COPY, postBadge, STATUS_META } from './content-labels.ts'
import { PLATFORMS_OF, postOf, type Platform, type Video } from './video-model.ts'

// One content card on Konten (Fase 5B, §5.3): meta badges, the title (two lines, full text in `title`),
// progress or the error, then for finished work the file, the article or caption, the platforms and
// "Hapus". Every feature of the old card stays (G-18); window.confirm is now ConfirmDialog (G-26).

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
  const { ext, label } = KIND_META[video.kind].file
  if (file.error) return <p className="ny-content-error" role="alert"><TriangleAlert {...CARD_ICON}/><span>{file.error}</span></p>
  if (!file.url) return <div className="ny-content-media" data-kind={video.kind} aria-busy="true">
    <span className="ny-content-media-frame ny-content-media-frame--loading"><Skeleton width="100%" height={160}/></span>
    <span className="ny-content-dim">Memuat {label}…</span>
  </div>
  return <div className="ny-content-media" data-kind={video.kind}>
    <span className="ny-content-media-frame">
      {video.kind === 'reel' ? <video src={file.url} controls playsInline preload="metadata"/> : <img src={file.url} alt={video.title ?? video.topic}/>}
    </span>
    <a className="ny-btn" href={file.url} download={`${video.kind}-${video.id.slice(0, 8)}.${ext}`}><Download {...CONTROL_ICON}/>Unduh {ext.toUpperCase()}</a>
  </div>
}

/** Copies `text`; the button says "Tersalin" with a check for two seconds. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setError(false)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError(true)
    }
  }
  return <>
    <Button onClick={copy} icon={copied ? <Check {...CONTROL_ICON}/> : <Copy {...CONTROL_ICON}/>} data-copied={copied || undefined}>
      {copied ? 'Tersalin' : label}
    </Button>
    {error && <p className="ny-content-error ny-content-error--inline" role="alert">Tidak bisa menyalin; pilih teksnya lalu salin manual.</p>}
  </>
}

/** A caption (with hashtags for a post) to read and copy. */
function CaptionBlock({ id, label, text, copyLabel }: { id: string; label: string; text: string; copyLabel: string }) {
  return <div className="ny-content-block">
    <div className="ny-content-block-head">
      <h4 id={id} className="ny-content-block-title">{label}</h4>
      <div className="ny-content-actions"><CopyButton text={text} label={copyLabel}/></div>
    </div>
    <p className="ny-content-caption" aria-labelledby={id}>{text}</p>
  </div>
}

/** A blog's article: rendered to read, or its Markdown, with copy and download. */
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
  return <div className="ny-content-block">
    {video.caption && <p className="ny-content-summary"><span className="ny-content-dim">Ringkasan (meta description):</span> {video.caption}</p>}
    <div className="ny-content-block-head">
      <div className="ny-segmented ny-segmented--compact" role="group" aria-label="Tampilan artikel">
        <Button pressed={!source} onClick={() => setSource(false)}>Baca</Button>
        <Button pressed={source} onClick={() => setSource(true)}>Markdown</Button>
      </div>
      <div className="ny-content-actions">
        <CopyButton text={markdown} label="Salin teks"/>
        <Button onClick={download} icon={<Download {...CONTROL_ICON}/>}>Unduh .md</Button>
      </div>
    </div>
    {source
      ? <pre className="ny-content-source" tabIndex={0} aria-label="Artikel (Markdown)">{markdown}</pre>
      : <div className="ny-content-article"><Markdown className="ny-prose" text={video.body}/></div>}
  </div>
}

/** Where finished content stands on a platform, with its link, its error, and a button to post it (again). */
function PostRow({ video, platform, canPost, onChanged }: { video: Video; platform: Platform; canPost: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [confirming, setConfirming] = useState(false)
  const post = postOf(video, platform)
  const { name, wait, action, done } = PLATFORM_COPY[platform]
  const verb = action.toLowerCase()
  const send = async () => {
    setBusy(true)
    setError(undefined)
    const result = await apiPost(`/api/videos/${video.id}/${platform}`)
    setBusy(false)
    if (!result.ok) { setError(result.message); return false }
    onChanged()
    return true
  }
  const start = () => { if (post.status === 'failed') setConfirming(true); else void send() }
  const offer = canPost && (post.status === null || post.status === 'failed')
  return <li className="ny-content-post" data-status={post.status ?? 'none'}>
    <div className="ny-content-post-main">
      <span className="ny-content-post-name">{name}</span>
      {post.status === null && <span className="ny-content-dim">Belum {platform === 'wordpress' ? 'dikirim' : 'diposting'}</span>}
      {post.status === 'publishing' && <span className="ny-content-dim ny-content-inline"><LoaderCircle {...CARD_ICON} className="ny-spin"/>{wait}</span>}
      {post.status === 'published' && <span className="ny-content-dim">
        {done} ke {name} {formatRelative(post.postedAt ?? undefined)}.
        {post.permalink && <> <a className="ny-content-link" href={post.permalink} target="_blank" rel="noopener">Buka di {name}<ExternalLink {...CARD_ICON}/><span className="ny-sr-only"> (tab baru)</span></a></>}
      </span>}
      {post.status === 'failed' && <span className="ny-content-post-error">{post.error ? `${name}: ${post.error}` : `Gagal ${verb} ke ${name}.`}</span>}
      {error && <span className="ny-content-post-error" role="alert">{error}</span>}
    </div>
    {offer && <Button className="ny-content-post-button" disabled={busy} aria-busy={busy || undefined} onClick={start}
      icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Send {...CONTROL_ICON}/>}>
      {post.status === 'failed' ? `Coba ${verb} lagi` : `${action} ke ${name}`}
    </Button>}
    {confirming && <ConfirmDialog title={`${action} ulang ke ${name}?`} confirmLabel={`${action} lagi`} busy={busy} error={error}
      description={platform === 'wordpress'
        ? `Pengiriman sebelumnya gagal. Pastikan artikel ini belum muncul di ${name}, lalu kirim lagi?`
        : `Posting sebelumnya gagal. Pastikan konten ini belum muncul di ${name}, lalu posting lagi?`}
      onCancel={() => { setConfirming(false); setError(undefined) }}
      onConfirm={() => { void send().then((ok) => { if (ok) setConfirming(false) }) }}/>}
  </li>
}

/** The line under the title: what it is (a reel's length and voice), who asked, when. */
function subline(video: Video): string {
  const parts = [
    ...(video.kind === 'reel' ? [`${video.durationSec} detik${video.voiceover ? '' : ' · tanpa suara'}`] : []),
    video.createdBy ?? 'Tanpa nama',
    formatRelative(video.createdAt),
  ]
  return parts.join(' · ')
}

/** `canPost`: per platform, whether an account is connected and the server can post there. */
export function VideoItem({ video, canPost, onChanged }: { video: Video; canPost: Record<Platform, boolean>; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const status = STATUS_META[video.status]
  const kind = KIND_META[video.kind]
  const KindIcon = kind.icon
  // A blog can go to WordPress; reels and posts to Instagram and Facebook.
  const platforms = PLATFORMS_OF[video.kind]
  const publishing = platforms.some((platform) => postOf(video, platform).status === 'publishing')
  const postText = [video.caption, video.hashtags].filter(Boolean).join('\n\n')
  const title = video.title ?? video.topic
  const titleId = `ny-content-${video.id}`

  const remove = async () => {
    setBusy(true)
    setError(undefined)
    try {
      const response = await apiFetch(`/api/videos/${video.id}`, { method: 'DELETE' })
      const data = await response.json().catch(() => undefined) as { error?: string } | undefined
      if (!response.ok) setError(describeFailure(response.status, data?.error))
      else { setConfirming(false); onChanged() }
    } catch {
      setError(describeFailure(undefined))
    } finally {
      setBusy(false)
    }
  }

  return <article className="ny-content-card" data-status={video.status} aria-labelledby={titleId}>
    <div className="ny-content-meta">
      <Badge icon={<KindIcon {...CARD_ICON}/>}>{kind.label}</Badge>
      <Badge tone={status.tone} icon={video.status === 'running' ? <LoaderCircle {...CARD_ICON} className="ny-spin"/> : undefined}>{status.label}</Badge>
      {platforms.map((platform) => {
        const postStatus = postOf(video, platform).status
        if (!postStatus) return null
        const badge = postBadge(platform, postStatus)
        return <Badge key={platform} tone={badge.tone} subtle>{badge.label}</Badge>
      })}
    </div>
    <div className="ny-content-heading">
      <h3 id={titleId} className="ny-content-title" title={title}>{title}</h3>
      <p className="ny-content-sub">{subline(video)}</p>
    </div>
    {(video.title || video.notes) && <dl className="ny-content-facts">
      {video.title && <div><dt>Topik</dt><dd>{video.topic}</dd></div>}
      {video.notes && <div><dt>Catatan</dt><dd>{video.notes}</dd></div>}
    </dl>}

    {video.status === 'running' && <p className="ny-content-progress"><LoaderCircle {...CARD_ICON} className="ny-spin"/><span>
      {video.kind === 'reel' && video.voiceover ? 'Claude Code sedang menulis naskah, membuat voiceover, dan merender' : kind.running} sejak {formatDateTime(video.startedAt ?? undefined)}. Biasanya {video.kind === 'reel' ? '5–20' : '2–10'} menit.
    </span></p>}
    {video.status === 'queued' && <p className="ny-content-progress"><span>Menunggu giliran. Worker mengambil satu konten setiap kali, dicek tiap menit.</span></p>}
    {video.status === 'failed' && video.error && <p className="ny-content-error"><TriangleAlert {...CARD_ICON}/><span>{video.error}</span></p>}

    {video.status === 'done' && <>
      {/* An image is small, so it shows right away; a reel waits for Putar. */}
      {video.kind !== 'reel' || open ? <ContentFile video={video}/>
        : <div><Button variant="primary" icon={<Play {...CONTROL_ICON}/>} onClick={() => setOpen(true)}>Putar{video.fileBytes ? <span className="ny-num ny-content-size">({formatBytes(video.fileBytes)})</span> : null}</Button></div>}
      {video.kind === 'blog' && <BlogArticle video={video}/>}
      {video.kind === 'reel' && video.caption && <CaptionBlock id={`${titleId}-caption`} label="Caption untuk Reels" text={video.caption} copyLabel="Salin caption"/>}
      {video.kind === 'post' && postText && <CaptionBlock id={`${titleId}-caption`} label="Caption dan hashtag" text={postText} copyLabel="Salin caption + hashtag"/>}
      <ul className="ny-content-posts" aria-label="Platform">
        {platforms.map((platform) => <PostRow key={platform} video={video} platform={platform} canPost={canPost[platform]} onChanged={onChanged}/>)}
      </ul>
    </>}

    {error && !confirming && <p className="ny-content-error" role="alert"><TriangleAlert {...CARD_ICON}/><span>{error}</span></p>}
    {video.status !== 'running' && !publishing && <div className="ny-content-foot">
      <Button variant="ghost" className="ny-content-delete" icon={<Trash2 {...CONTROL_ICON}/>} disabled={busy} onClick={() => { setError(undefined); setConfirming(true) }}>Hapus</Button>
    </div>}
    {confirming && <ConfirmDialog tone="danger" title={`Hapus ${kind.label.toLowerCase()} ini?`} description="Tindakan ini tidak bisa dibatalkan." confirmLabel="Hapus" busy={busy} error={error}
      onCancel={() => { setConfirming(false); setError(undefined) }} onConfirm={() => void remove()}>
      <p className="ny-confirm-quote">{title}</p>
    </ConfirmDialog>}
  </article>
}
