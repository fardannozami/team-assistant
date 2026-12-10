import { useState, type FormEvent } from 'react'
import { PLATFORMS, send, type VideoSettings } from './video-model.ts'

/**
 * The WordPress site blogs are sent to: its address, a username and an Application Password, which the
 * API checks with the site and stores encrypted; whether a blog lands as a draft or goes live; and
 * whether every finished blog is sent right away.
 */
export function WordPressSettings({ current, onSaved }: { current?: VideoSettings; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  if (!current) return null
  const state = current.wordpress
  const info = PLATFORMS.wordpress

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
  const startEditing = () => {
    setUrl(state.url ?? '')
    setUsername(state.username ?? '')
    setEditing(true)
    setMessage(undefined)
  }
  const connect = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(send<VideoSettings>('PUT', '/api/videos/settings', { wordpressUrl: url, wordpressUsername: username, wordpressAppPassword: password }), `${info.name} terhubung.`)) {
      setPassword('')
      setEditing(false)
    }
  }
  const disconnect = async () => {
    if (!window.confirm('Putuskan WordPress? Artikel blog tidak akan dikirim ke sana lagi.')) return
    await run(send<VideoSettings>('DELETE', '/api/videos/settings/wordpress'), `${info.name} diputus.`)
  }
  const setPostStatus = (postStatus: 'draft' | 'publish') =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { wordpressPostStatus: postStatus }), postStatus === 'draft' ? 'Artikel masuk WordPress sebagai draft.' : 'Artikel langsung terbit di WordPress.')
  const toggleAutoPost = (autoPost: boolean) =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { wordpressAutoPost: autoPost }), autoPost ? 'Artikel yang selesai akan langsung dikirim ke WordPress.' : 'Kirim otomatis dimatikan.')

  return <section className="card video-form-card" aria-labelledby="wordpress-title">
    <div className="video-item-head">
      <div><p className="eyebrow">PENGATURAN · BLOG</p><h2 id="wordpress-title">{info.name}</h2></div>
      <span className={`badge ${state.connected ? 'good' : 'unknown'}`}>{state.connected ? state.account ?? 'Terhubung' : 'Belum terhubung'}</span>
    </div>
    <p className="muted">{info.about} <a href={info.docs} target="_blank" rel="noopener">Tentang Application Password</a>. Password disimpan terenkripsi.</p>
    {editing || !state.connected
      ? <form className="instruction-form" onSubmit={connect}>
        <label className="field-label" htmlFor="wordpress-url">Alamat situs</label>
        <input id="wordpress-url" className="text-input" type="url" inputMode="url" placeholder="https://blog.contoh.com" value={url} onChange={(event) => setUrl(event.target.value)} maxLength={300} required/>
        <label className="field-label" htmlFor="wordpress-username">Username WordPress</label>
        <input id="wordpress-username" className="text-input" autoComplete="off" value={username} onChange={(event) => setUsername(event.target.value)} maxLength={100} required/>
        <label className="field-label" htmlFor="wordpress-password">{info.tokenLabel}</label>
        <input id="wordpress-password" className="text-input" type="password" autoComplete="off" placeholder="xxxx xxxx xxxx xxxx xxxx xxxx" value={password} onChange={(event) => setPassword(event.target.value)} minLength={16} maxLength={200} required/>
        <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || !url.trim() || !username.trim() || password.trim().length < 16}>{busy ? 'Memeriksa…' : 'Hubungkan'}</button>{state.connected && <button type="button" className="secondary-button" onClick={() => { setEditing(false); setPassword('') }}>Batal</button>}</div>
      </form>
      : <>
        <p className="muted">{state.url} · {state.username}</p>
        <label className="select-label">Status post <select value={state.postStatus} disabled={busy} onChange={(event) => setPostStatus(event.target.value as 'draft' | 'publish')}><option value="draft">Draft (dicek dulu di wp-admin)</option><option value="publish">Langsung terbit</option></select></label>
        <label className="check-label"><input type="checkbox" checked={state.autoPost} disabled={busy} onChange={(event) => toggleAutoPost(event.target.checked)}/> Kirim otomatis ke {info.name} setiap artikel blog selesai</label>
        <div className="review-actions"><span className="muted">Password ····{state.hint}</span><button type="button" className="secondary-button" onClick={startEditing}>Ganti akun</button><button type="button" className="secondary-button bad" disabled={busy} onClick={disconnect}>Putuskan</button></div>
      </>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}
