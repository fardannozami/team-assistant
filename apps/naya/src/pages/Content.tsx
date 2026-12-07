import { useState, type FormEvent } from 'react'
import { apiPost } from '../access.ts'
import { usePolling } from '../polling.ts'
import { EmptyState, LoadingState, PageTitle } from '../ui.tsx'
import { VideoItem } from './videos/VideoItem.tsx'
import { VoiceSettings } from './videos/VoiceSettings.tsx'
import { PostingSettings } from './videos/PostingSettings.tsx'
import { DURATIONS, PROVIDERS, voiceReady, type Video, type VideoSettings } from './videos/video-model.ts'

// Video Reels (Owner/Admin): a topic goes into a queue; video-worker on the server has Claude Code
// write and render a 9:16 reel with HyperFrames and an Indonesian voiceover, then uploads the MP4.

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

  return <><PageTitle eyebrow="CLAUDE CODE × HYPERFRAMES" title="Video Reels">Tulis topiknya, Claude Code membuat naskah, voiceover bahasa Indonesia (atau teks kinetik tanpa suara), caption, dan animasi 9:16 siap upload ke Instagram Reels atau TikTok, atau langsung diposting ke Instagram dan Facebook.</PageTitle>
    <VoiceSettings current={settings} failure={settingsRequest.status === 'failed' && !savedSettings ? settingsRequest.message : undefined} onSaved={setSavedSettings}/>
    <PostingSettings platform="instagram" current={settings} onSaved={setSavedSettings}/>
    <PostingSettings platform="facebook" current={settings} onSaved={setSavedSettings}/>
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
      : <div className="video-list">{list.data.videos.map((video) => <VideoItem key={video.id} video={video} canPost={{ instagram: Boolean(settings?.instagram.connected && settings.instagram.available), facebook: Boolean(settings?.facebook.connected) }} onChanged={list.refresh}/>)}</div>)}
  </>
}
