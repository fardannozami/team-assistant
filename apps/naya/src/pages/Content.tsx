import { useState, type FormEvent } from 'react'
import { apiPost } from '../access.ts'
import { usePolling } from '../polling.ts'
import { EmptyState, LoadingState, PageTitle } from '../ui.tsx'
import { VideoItem } from './videos/VideoItem.tsx'
import { VoiceSettings } from './videos/VoiceSettings.tsx'
import { PostingSettings } from './videos/PostingSettings.tsx'
import { WordPressSettings } from './videos/WordPressSettings.tsx'
import { BrandSelect } from './brands/BrandSelect.tsx'
import { DURATIONS, KINDS, PROVIDERS, voiceReady, type ContentKind, type Video, type VideoSettings } from './videos/video-model.ts'

// Konten (Owner/Admin): a topic for a blog article, a social post or a reel goes into one queue;
// video-worker on the server has Claude Code write it and design its image (HTML rendered to JPEG)
// or, for a reel, render a 9:16 video with HyperFrames and an Indonesian voiceover.

const KIND_LIST = Object.keys(KINDS) as ContentKind[]

export function Content() {
  const list = usePolling<{ videos: Video[]; fetchedAt: string }>('/api/videos', 10_000)
  const [kind, setKind] = useState<ContentKind>('blog')
  const [filter, setFilter] = useState<ContentKind | 'all'>('all')
  const [topic, setTopic] = useState('')
  const [durationSec, setDurationSec] = useState<typeof DURATIONS[number]>(30)
  const [notes, setNotes] = useState('')
  const [wantsVoiceover, setWantsVoiceover] = useState(true)
  // Written and designed in this brand's style ('' none); starts on the default brand.
  const [brandId, setBrandId] = useState('auto')
  const settingsRequest = usePolling<VideoSettings>('/api/videos/settings', 0)
  const [savedSettings, setSavedSettings] = useState<VideoSettings>()
  const settings = savedSettings ?? (settingsRequest.status === 'ready' ? settingsRequest.data : undefined)
  // Without the chosen provider's key there is no voiceover: the reel is kinetic text only. While unknown, the API decides.
  const noKey = settings !== undefined && !voiceReady(settings)
  const voiceover = wantsVoiceover && !noKey
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const reel = kind === 'reel'

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setMessage(undefined)
    const result = await apiPost<{ id: string }>('/api/videos', { kind, topic, ...(reel ? { durationSec, voiceover } : {}), ...(notes.trim() ? { notes } : {}), ...(brandId && brandId !== 'auto' ? { brandId } : {}) })
    setBusy(false)
    if (!result.ok) {
      setMessage({ ok: false, text: result.message })
      return
    }
    setTopic('')
    setNotes('')
    setMessage({ ok: true, text: `Masuk antrean. ${KINDS[kind].label} muncul di bawah setelah selesai dibuat.` })
    list.refresh()
  }

  const items = list.status === 'ready' ? list.data.videos.filter((video) => filter === 'all' || video.kind === filter) : []
  const canPost = { instagram: Boolean(settings?.instagram.connected && settings.instagram.available), facebook: Boolean(settings?.facebook.connected), wordpress: Boolean(settings?.wordpress.connected) }
  return <><PageTitle eyebrow="CLAUDE CODE" title="Konten">Tulis topiknya, Claude Code membuat artikel blog dengan gambar sampul, post media sosial (gambar, caption, dan hashtag), atau video Reels 9:16. Artikel blog bisa dikirim ke WordPress; post dan Reels bisa langsung diposting ke Instagram dan Facebook.</PageTitle>
    <section className="card video-form-card" aria-labelledby="video-form-title">
      <h2 id="video-form-title">Buat konten baru</h2>
      <div className="quick-filters" role="group" aria-label="Jenis konten">{KIND_LIST.map((item) => <button type="button" key={item} className="chip chip-button" aria-pressed={kind === item} onClick={() => { setKind(item); setMessage(undefined) }}>{KINDS[item].tab}</button>)}</div>
      <p className="small-note">{KINDS[kind].about}</p>
      <form className="instruction-form" onSubmit={submit}>
        <label className="field-label" htmlFor="video-topic">Topik</label>
        <textarea id="video-topic" value={topic} onChange={(event) => setTopic(event.target.value)} minLength={3} maxLength={500} placeholder={KINDS[kind].placeholder} required autoFocus/>
        <BrandSelect value={brandId} onChange={setBrandId}/>
        {reel && <>
          <label className="select-label">Durasi <select value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value) as typeof durationSec)}>{DURATIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} detik</option>)}</select></label>
          <label className="check-label"><input type="checkbox" checked={voiceover} disabled={noKey} onChange={(event) => setWantsVoiceover(event.target.checked)}/> Dengan voiceover bahasa Indonesia</label>
          {noKey ? <p className="small-note">API key {settings && PROVIDERS[settings.voiceProvider].name} belum diisi, jadi video dibuat <b>tanpa suara</b>: pesannya dibawa teks kinetik di layar. Isi key di pengaturan suara di bawah, atau pilih Edge TTS (gratis), untuk video bersuara.</p>
            : !voiceover && <p className="small-note">Tanpa suara: pesannya dibawa teks kinetik di layar. Musik bisa ditambahkan saat upload ke Instagram atau TikTok.</p>}
        </>}
        <label className="field-label" htmlFor="video-notes">Catatan gaya / audiens (opsional)</label>
        <textarea id="video-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} placeholder="mis. target pemilik toko online, nada santai, warna brand hijau"/>
        <button type="submit" className="primary-button" disabled={busy || topic.trim().length < 3}>{busy ? 'Mengirim…' : KINDS[kind].submit}</button>
        {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      </form>
    </section>
    {reel && <VoiceSettings current={settings} failure={settingsRequest.status === 'failed' && !savedSettings ? settingsRequest.message : undefined} onSaved={setSavedSettings}/>}
    {kind === 'blog' ? <WordPressSettings current={settings} onSaved={setSavedSettings}/> : <>
      <PostingSettings platform="instagram" current={settings} onSaved={setSavedSettings}/>
      <PostingSettings platform="facebook" current={settings} onSaved={setSavedSettings}/>
    </>}
    <div className="quick-filters video-filters" role="group" aria-label="Tampilkan">{(['all', ...KIND_LIST] as const).map((item) => <button type="button" key={item} className="chip chip-button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'all' ? 'Semua' : KINDS[item].label}</button>)}</div>
    {list.status === 'pending' && <LoadingState message="Memuat daftar konten…"/>}
    {list.status === 'failed' && <p className="form-error" role="alert">{list.message}</p>}
    {list.status === 'ready' && (items.length === 0
      ? <EmptyState title="Belum ada konten">Konten yang Anda buat akan muncul di sini.</EmptyState>
      : <div className="video-list">{items.map((video) => <VideoItem key={video.id} video={video} canPost={canPost} onChanged={list.refresh}/>)}</div>)}
  </>
}
