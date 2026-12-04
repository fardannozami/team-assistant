import { useState, type FormEvent } from 'react'
import { send, type VideoSettings } from './video-model.ts'

const TOKEN_DOCS = 'https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started'

/**
 * The Instagram account finished reels are posted to: a long-lived access token (the API checks it
 * with Meta and stores it encrypted) and whether every finished reel is posted right away.
 */
export function InstagramSettings({ current, onSaved }: { current?: VideoSettings; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  if (!current) return null
  const instagram = current.instagram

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
    if (await run(send<VideoSettings>('PUT', '/api/videos/settings', { instagramAccessToken: token }), 'Akun Instagram terhubung.')) {
      setToken('')
      setEditing(false)
    }
  }
  const disconnect = async () => {
    if (!window.confirm('Putuskan akun Instagram? Video tidak akan diposting otomatis lagi.')) return
    await run(send<VideoSettings>('DELETE', '/api/videos/settings/instagram'), 'Akun Instagram diputus.')
  }
  const toggleAutoPost = (autoPost: boolean) =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { instagramAutoPost: autoPost }), autoPost ? 'Video yang selesai akan langsung diposting ke Instagram.' : 'Posting otomatis dimatikan.')

  return <section className="card video-form-card" aria-labelledby="instagram-title">
    <div className="video-item-head">
      <div><p className="eyebrow">PENGATURAN · POSTING</p><h2 id="instagram-title">Instagram</h2></div>
      <span className={`badge ${instagram.connected ? 'good' : 'unknown'}`}>{instagram.connected ? `@${instagram.username ?? '…'}` : 'Belum terhubung'}</span>
    </div>
    {!instagram.available && <p className="form-error">Server belum mengatur <code>API_PUBLIC_URL</code>, jadi Instagram tidak bisa mengambil videonya. Minta admin server mengisinya.</p>}
    <p className="muted">Butuh akun Instagram profesional (Bisnis atau Kreator) dan access token jangka panjang dari aplikasi Meta dengan izin <code>instagram_business_content_publish</code>. <a href={TOKEN_DOCS} target="_blank" rel="noopener">Cara membuat token</a>. Token disimpan terenkripsi dan diperpanjang otomatis setiap kali memposting.</p>
    {editing || !instagram.connected
      ? <form className="instruction-form" onSubmit={connect}>
        <label className="field-label" htmlFor="instagram-token">Access token Instagram</label>
        <input id="instagram-token" className="text-input" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} minLength={20} maxLength={1000} required/>
        <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || token.trim().length < 20}>{busy ? 'Memeriksa…' : 'Hubungkan'}</button>{instagram.connected && <button type="button" className="secondary-button" onClick={() => { setEditing(false); setToken('') }}>Batal</button>}</div>
      </form>
      : <>
        <label className="check-label"><input type="checkbox" checked={instagram.autoPost} disabled={busy || !instagram.available} onChange={(event) => toggleAutoPost(event.target.checked)}/> Posting otomatis ke Instagram setiap video selesai, dengan caption-nya</label>
        <div className="review-actions"><span className="muted">Token ····{instagram.hint}</span><button type="button" className="secondary-button" onClick={() => { setEditing(true); setMessage(undefined) }}>Ganti token</button><button type="button" className="secondary-button bad" disabled={busy} onClick={disconnect}>Putuskan</button></div>
      </>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}
