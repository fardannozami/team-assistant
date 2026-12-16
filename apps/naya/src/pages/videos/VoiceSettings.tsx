import { ExternalLink } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, CARD_ICON, ConfirmDialog, Input, Select } from '../../components/ny-ui/index.ts'
import { formatRelative } from '../../format.ts'
import { GENDER_LABEL, PROVIDER_COPY, PROVIDER_ORDER } from './content-labels.ts'
import { useSettingsSave } from './settings-save.ts'
import { SettingsMessage } from './SettingsMessage.tsx'
import { PROVIDERS, send, type VideoSettings, type VoiceProvider } from './video-model.ts'

/**
 * Who voices the reels (inside the "Suara" accordion on Konten): the provider (Edge TTS is free; the others
 * use the workspace's own key, stored encrypted by the API) and the voice. Saving hands the new state up.
 */
export function VoiceSettings({ current, onSaved }: { current: VideoSettings; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [key, setKey] = useState('')
  const [confirming, setConfirming] = useState(false)
  const { busy, message, setMessage, run } = useSettingsSave(onSaved)
  const provider = current.voiceProvider
  const copy = PROVIDER_COPY[provider]
  // The key field and its link stay those of video-model.ts (API field names, not words on screen).
  const info = PROVIDERS[provider]
  // Gemini's key belongs to the AI settings: shown here, changed there.
  const keyState = provider === 'edge' || provider === 'gemini' ? undefined : current.keys[provider]

  const saveKey = async (event: FormEvent) => {
    event.preventDefault()
    if (!info.keyField) return
    if (await run(send<VideoSettings>('PUT', '/api/videos/settings', { [info.keyField]: key }), `Kunci API ${copy.name} tersimpan.`)) {
      setKey('')
      setEditing(false)
    }
  }
  const removeKey = async () => {
    if (await run(send<VideoSettings>('DELETE', `/api/videos/settings/keys/${provider}`), `Kunci API ${copy.name} dihapus.`)) setConfirming(false)
  }

  return <div className="ny-settings-body">
    <div className="ny-settings-row">
      <div className="ny-field">
        <span className="ny-label">Penyedia</span>
        <Select className="ny-field-select" label="Penyedia suara" value={provider} disabled={busy}
          onValueChange={(value) => { setEditing(false); setKey(''); void run(send<VideoSettings>('PUT', '/api/videos/settings', { voiceProvider: value }), 'Penyedia suara diganti.') }}
          options={PROVIDER_ORDER.map((value: VoiceProvider) => ({ value, label: PROVIDER_COPY[value].name, textValue: PROVIDER_COPY[value].name }))}/>
      </div>
      <div className="ny-field">
        <span className="ny-label">Suara</span>
        <Select className="ny-field-select" label="Suara" value={current.voiceGender} disabled={busy}
          onValueChange={(value) => void run(send<VideoSettings>('PUT', '/api/videos/settings', { voiceGender: value }), 'Suara diganti.')}
          options={(['female', 'male'] as const).map((value) => ({ value, label: GENDER_LABEL[value], textValue: GENDER_LABEL[value] }))}/>
      </div>
    </div>
    <p className="ny-settings-text">{copy.about}{info.keyUrl && <> Buat kunci di <a className="ny-content-link" href={info.keyUrl} target="_blank" rel="noopener">{new URL(info.keyUrl).host}<ExternalLink {...CARD_ICON}/><span className="ny-sr-only"> (tab baru)</span></a>. Kunci disimpan terenkripsi dan tidak pernah ditampilkan lagi.</>}</p>
    {provider === 'gemini' && <p className="ny-settings-text">{current.keys.gemini.configured
      ? <>Kunci Gemini dari Pengaturan › AI terpasang <span className="ny-num">····{current.keys.gemini.hint}</span>.</>
      : 'Pengaturan › AI di dashboard belum memakai Gemini. Pilih Gemini di sana dan isi kuncinya dulu.'}</p>}
    {keyState && (editing || !keyState.configured
      ? <form className="ny-settings-form" onSubmit={saveKey}>
        <div className="ny-field">
          <label className="ny-label" htmlFor="ny-voice-key">Kunci API {copy.name}</label>
          <Input id="ny-voice-key" type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} minLength={10} maxLength={300} required/>
        </div>
        <div className="ny-settings-actions">
          {keyState.configured && <Button onClick={() => { setEditing(false); setKey('') }}>Batal</Button>}
          <Button type="submit" variant="primary" disabled={busy || key.trim().length < 10}>{busy ? 'Menyimpan…' : 'Simpan kunci'}</Button>
        </div>
      </form>
      : <div className="ny-settings-key">
        <span className="ny-content-dim">Kunci terpasang <span className="ny-num">····{keyState.hint}</span></span>
        <div className="ny-settings-actions">
          <Button onClick={() => { setEditing(true); setMessage(undefined) }}>Ganti kunci</Button>
          <Button variant="danger" disabled={busy} onClick={() => { setMessage(undefined); setConfirming(true) }}>Hapus kunci</Button>
        </div>
      </div>)}
    {current.updatedAt && <p className="ny-settings-updated">Diubah {formatRelative(current.updatedAt)}{current.updatedBy ? ` oleh ${current.updatedBy}` : ''}.</p>}
    <SettingsMessage message={confirming ? undefined : message}/>
    {confirming && <ConfirmDialog tone="danger" title={`Hapus kunci API ${copy.name}?`} confirmLabel="Hapus kunci" busy={busy} error={message && !message.ok ? message.text : undefined}
      description={`Video bersuara tidak bisa dibuat dengan ${copy.name} sampai kunci diisi lagi.`}
      onCancel={() => { setConfirming(false); setMessage(undefined) }} onConfirm={() => void removeKey()}/>}
  </div>
}
