import { Info, LoaderCircle } from 'lucide-react'
import { useState, type FormEvent, type RefObject } from 'react'
import { apiPost } from '../../access.ts'
import { Button, CARD_ICON, CONTROL_ICON } from '../../components/ny-ui/index.ts'
import { BrandPicker } from '../board/BrandPicker.tsx'
import { KIND_META, KIND_ORDER, PROVIDER_COPY } from './content-labels.ts'
import { DURATIONS, voiceReady, type ContentKind, type VideoSettings } from './video-model.ts'

const TOPIC_MAX = 500
const NOTES_MAX = 1000

/**
 * "Buat konten baru" (Fase 5B, §5.3): kind (clean buttons with lucide icons, no emoji), topic (3–500, no
 * autoFocus so a phone keyboard does not jump up), brand (BrandPicker, the Radix picker over useBrands()
 * with a "Tanpa brand" sentinel), for a reel its length and voiceover, notes (≤1000), then POST /api/videos
 * with the same body as before. `settings` is undefined while unknown: then the API decides the voice.
 */
export function ContentForm({ settings, topicRef, onCreated }: { settings?: VideoSettings; topicRef?: RefObject<HTMLTextAreaElement | null>; onCreated: () => void }) {
  const [kind, setKind] = useState<ContentKind>('blog')
  const [topic, setTopic] = useState('')
  const [durationSec, setDurationSec] = useState<typeof DURATIONS[number]>(30)
  const [notes, setNotes] = useState('')
  const [wantsVoiceover, setWantsVoiceover] = useState(true)
  // Written and designed in this brand's style ('' none); starts on the default brand.
  const [brandId, setBrandId] = useState('auto')
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  // Without the chosen provider's key there is no voiceover: the reel is kinetic text only.
  const noKey = settings !== undefined && !voiceReady(settings)
  const voiceover = wantsVoiceover && !noKey
  const reel = kind === 'reel'
  const meta = KIND_META[kind]

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (topic.trim().length < 3) {
      setInvalid(true)
      topicRef?.current?.focus()
      return
    }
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
    setMessage({ ok: true, text: `Masuk antrean. ${meta.label} muncul di daftar konten setelah selesai dibuat.` })
    onCreated()
  }

  return <section className="ny-content-panel ny-content-form" aria-labelledby="ny-content-form-title">
    <div className="ny-content-panel-head">
      <h2 id="ny-content-form-title" className="ny-content-panel-title">Buat konten baru</h2>
      <p className="ny-content-panel-lead">Tulis topiknya, Claude Code membuat artikel blog, post media sosial, atau video Reels 9:16.</p>
    </div>
    <form className="ny-form" onSubmit={submit} noValidate>
      <div className="ny-field">
        <span className="ny-label" id="ny-content-kind-label">Jenis</span>
        <div className="ny-segmented ny-kind-picker" role="group" aria-labelledby="ny-content-kind-label">
          {KIND_ORDER.map((item) => {
            const Icon = KIND_META[item].icon
            return <Button key={item} pressed={kind === item} icon={<Icon {...CONTROL_ICON}/>} onClick={() => { setKind(item); setMessage(undefined) }}>{KIND_META[item].label}</Button>
          })}
        </div>
        <p className="ny-hint">{meta.about}</p>
      </div>

      <div className="ny-field">
        <div className="ny-label-row">
          <label className="ny-label" htmlFor="ny-content-topic">Topik</label>
          <span className="ny-hint ny-num" aria-hidden="true">{topic.length}/{TOPIC_MAX}</span>
        </div>
        <textarea id="ny-content-topic" ref={topicRef} className="ny-textarea ny-content-topic" value={topic} rows={3} minLength={3} maxLength={TOPIC_MAX} placeholder={meta.placeholder} required
          aria-invalid={invalid || undefined} aria-describedby={invalid ? 'ny-content-topic-error' : undefined}
          onChange={(event) => { setTopic(event.target.value); if (invalid && event.target.value.trim().length >= 3) setInvalid(false) }}/>
        {invalid && <p id="ny-content-topic-error" className="ny-field-error">Topik minimal 3 karakter.</p>}
      </div>

      <BrandPicker value={brandId} onChange={setBrandId}/>

      {reel && <>
        <div className="ny-field">
          <span className="ny-label" id="ny-content-duration-label">Durasi</span>
          <div className="ny-segmented" role="group" aria-labelledby="ny-content-duration-label">
            {DURATIONS.map((seconds) => <Button key={seconds} pressed={durationSec === seconds} onClick={() => setDurationSec(seconds)}><span className="ny-num">{seconds}</span> detik</Button>)}
          </div>
        </div>
        <div className="ny-field">
          <label className="ny-check" data-disabled={noKey || undefined}>
            <input type="checkbox" checked={voiceover} disabled={noKey} onChange={(event) => setWantsVoiceover(event.target.checked)} aria-describedby="ny-content-voice-note"/>
            <span className="ny-check-text">Dengan voiceover bahasa Indonesia</span>
          </label>
          {noKey
            ? <div className="ny-note" id="ny-content-voice-note"><Info {...CARD_ICON}/><p>Kunci API {settings && PROVIDER_COPY[settings.voiceProvider].name} belum diisi, jadi video dibuat <strong>tanpa suara</strong>: pesannya dibawa teks kinetik di layar. Isi kuncinya di Pengaturan platform › Suara Reels, atau pilih Edge TTS (gratis), untuk video bersuara.</p></div>
            : !voiceover && <div className="ny-note" id="ny-content-voice-note"><Info {...CARD_ICON}/><p>Tanpa suara: pesannya dibawa teks kinetik di layar. Musik bisa ditambahkan saat mengunggah ke Instagram atau TikTok.</p></div>}
        </div>
      </>}

      <div className="ny-field">
        <div className="ny-label-row">
          <label className="ny-label" htmlFor="ny-content-notes">Catatan gaya / audiens <span className="ny-hint-inline">(opsional)</span></label>
          <span className="ny-hint ny-num" aria-hidden="true">{notes.length}/{NOTES_MAX}</span>
        </div>
        <textarea id="ny-content-notes" className="ny-textarea ny-content-notes" value={notes} rows={2} maxLength={NOTES_MAX} onChange={(event) => setNotes(event.target.value)}
          placeholder="mis. target pemilik toko online, nada santai, warna brand hijau"/>
      </div>

      {message && <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <div className="ny-form-actions">
        <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined} icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : undefined}>{busy ? 'Mengirim…' : 'Buat Konten'}</Button>
      </div>
    </form>
  </section>
}
