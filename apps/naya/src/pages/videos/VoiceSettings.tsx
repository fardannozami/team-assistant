import { useState, type FormEvent } from 'react'
import { formatRelative } from '../../format.ts'
import { PROVIDERS, send, voiceReady, type VideoSettings, type VoiceProvider } from './video-model.ts'

/**
 * Who voices the reels: the provider (Edge TTS is free; the others use the workspace's own key, stored
 * encrypted by the API) and the voice. `current` is undefined while loading (or when it failed:
 * `failure`); saving hands the new state up.
 */
export function VoiceSettings({ current, failure, onSaved }: { current?: VideoSettings; failure?: string; onSaved: (settings: VideoSettings) => void }) {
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
