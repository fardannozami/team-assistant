import { useState, type FormEvent } from 'react'
import { PLATFORMS, send, type Platform, type VideoSettings } from './video-model.ts'

/** WordPress has its own card (WordPressSettings): an address, a username and an Application Password. */
type SocialPlatform = Exclude<Platform, 'wordpress'>

const AUTO_FIELD: Record<SocialPlatform, string> = { instagram: 'instagramAutoPost', facebook: 'facebookAutoPost' }
const TOKEN_FIELD: Record<SocialPlatform, string> = { instagram: 'instagramAccessToken', facebook: 'facebookPageToken' }

/**
 * Where finished posts and reels are posted (Instagram or a Facebook Page): an access token, which the
 * API checks with Meta and stores encrypted, and whether every finished reel is posted right away.
 */
export function PostingSettings({ platform, current, onSaved }: { platform: SocialPlatform; current?: VideoSettings; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  if (!current) return null
  const state = current[platform]
  const info = PLATFORMS[platform]
  const account = platform === 'instagram' ? `@${state.account ?? '…'}` : state.account ?? 'Page'

  const run = async (request: Promise<{ ok: true; data: VideoSettings } | { ok: false; message: string }>, done: string) => {
    setBusy(true)
    setMessage(undefined)
    const result = await request
    setBusy(false)
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return false }
    onSaved(result.data)
    setMessage({ ok: true, text: done })
    return true
  }
  const connect = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(send<VideoSettings>('PUT', '/api/videos/settings', { [TOKEN_FIELD[platform]]: token }), `${info.name} terhubung.`)) {
      setToken('')
      setEditing(false)
    }
  }
  const disconnect = async () => {
    if (!window.confirm(`Putuskan ${info.name}? Video tidak akan diposting otomatis ke sana lagi.`)) return
    await run(send<VideoSettings>('DELETE', `/api/videos/settings/${platform}`), `${info.name} diputus.`)
  }
  const toggleAutoPost = (autoPost: boolean) =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { [AUTO_FIELD[platform]]: autoPost }), autoPost ? `Video yang selesai akan langsung diposting ke ${info.name}.` : 'Posting otomatis dimatikan.')

  return <section className="card video-form-card" aria-labelledby={`${platform}-title`}>
    <div className="video-item-head">
      <div><p className="eyebrow">PENGATURAN · POSTING</p><h2 id={`${platform}-title`}>{info.name}</h2></div>
      <span className={`badge ${state.connected ? 'good' : 'unknown'}`}>{state.connected ? account : 'Belum terhubung'}</span>
    </div>
    {!state.available && <p className="form-error">Server belum mengatur <code>API_PUBLIC_URL</code>, jadi {info.name} tidak bisa mengambil gambar atau videonya. Minta admin server mengisinya.</p>}
    <p className="muted">{info.about} <a href={info.docs} target="_blank" rel="noopener">Cara membuat token</a>. Token disimpan terenkripsi.</p>
    {editing || !state.connected
      ? <form className="instruction-form" onSubmit={connect}>
        <label className="field-label" htmlFor={`${platform}-token`}>{info.tokenLabel}</label>
        <input id={`${platform}-token`} className="text-input" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} minLength={20} maxLength={1000} required/>
        <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || token.trim().length < 20}>{busy ? 'Memeriksa…' : 'Hubungkan'}</button>{state.connected && <button type="button" className="secondary-button" onClick={() => { setEditing(false); setToken('') }}>Batal</button>}</div>
      </form>
      : <>
        <label className="check-label"><input type="checkbox" checked={state.autoPost} disabled={busy || !state.available} onChange={(event) => toggleAutoPost(event.target.checked)}/> Posting otomatis ke {info.name} setiap video Reels selesai, dengan caption-nya (post sosmed diposting lewat tombolnya)</label>
        <div className="review-actions"><span className="muted">Token ····{state.hint}</span><button type="button" className="secondary-button" onClick={() => { setEditing(true); setMessage(undefined) }}>Ganti token</button><button type="button" className="secondary-button bad" disabled={busy} onClick={disconnect}>Putuskan</button></div>
      </>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}
