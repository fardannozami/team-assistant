import { ExternalLink } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, CARD_ICON, ConfirmDialog, Input, Select } from '../../components/ny-ui/index.ts'
import { PLATFORM_COPY } from './content-labels.ts'
import { useSettingsSave } from './settings-save.ts'
import { SettingsMessage } from './SettingsMessage.tsx'
import { PLATFORMS, send, type VideoSettings } from './video-model.ts'

type PostStatus = VideoSettings['wordpress']['postStatus']
const POST_STATUS_LABEL: Record<PostStatus, string> = { draft: 'Draf (dicek dulu di wp-admin)', publish: 'Langsung terbit' }

/**
 * The WordPress site blogs are sent to (inside its accordion on Konten): its address, a username and an
 * Application Password, which the API checks with the site and stores encrypted; whether a blog lands as
 * a draft or goes live; and whether every finished blog is sent right away.
 */
export function WordPressSettings({ current, onSaved }: { current: VideoSettings; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirming, setConfirming] = useState(false)
  const { busy, message, setMessage, run } = useSettingsSave(onSaved)
  const state = current.wordpress
  const copy = PLATFORM_COPY.wordpress

  const startEditing = () => {
    setUrl(state.url ?? '')
    setUsername(state.username ?? '')
    setEditing(true)
    setMessage(undefined)
  }
  // The saved publish status goes along: the API checks the account's rights for it (publish_posts for
  // "Langsung terbit"), and without it reads "draft" (videos.ts), so an account that cannot publish would pass.
  const connect = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(send<VideoSettings>('PUT', '/api/videos/settings', { wordpressUrl: url, wordpressUsername: username, wordpressAppPassword: password, wordpressPostStatus: state.postStatus }), `${copy.name} terhubung.`)) {
      setPassword('')
      setEditing(false)
    }
  }
  const disconnect = async () => {
    if (await run(send<VideoSettings>('DELETE', '/api/videos/settings/wordpress'), `${copy.name} diputus.`)) setConfirming(false)
  }
  const setPostStatus = (postStatus: PostStatus) =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { wordpressPostStatus: postStatus }), postStatus === 'draft' ? 'Artikel masuk WordPress sebagai draf.' : 'Artikel langsung terbit di WordPress.')
  const toggleAutoPost = (autoPost: boolean) =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { wordpressAutoPost: autoPost }), autoPost ? 'Artikel yang selesai akan langsung dikirim ke WordPress.' : 'Kirim otomatis dimatikan.')

  return <div className="ny-settings-body">
    {state.connected && !editing && <p className="ny-settings-account"><span className="ny-content-dim">Situs</span> <strong>{state.account ?? state.url}</strong> <span className="ny-content-dim">· {state.url} · {state.username}</span></p>}
    <p className="ny-settings-text">{copy.about} <a className="ny-content-link" href={PLATFORMS.wordpress.docs} target="_blank" rel="noopener">Tentang Application Password<ExternalLink {...CARD_ICON}/><span className="ny-sr-only"> (tab baru)</span></a>. Kata sandi disimpan terenkripsi.</p>
    {editing || !state.connected
      ? <form className="ny-settings-form" onSubmit={connect}>
        <div className="ny-field">
          <label className="ny-label" htmlFor="ny-wordpress-url">Alamat situs</label>
          <Input id="ny-wordpress-url" type="url" inputMode="url" placeholder="https://blog.contoh.com" value={url} onChange={(event) => setUrl(event.target.value)} maxLength={300} required/>
        </div>
        <div className="ny-field">
          <label className="ny-label" htmlFor="ny-wordpress-username">Nama pengguna WordPress</label>
          <Input id="ny-wordpress-username" autoComplete="off" value={username} onChange={(event) => setUsername(event.target.value)} maxLength={100} required/>
        </div>
        <div className="ny-field">
          <label className="ny-label" htmlFor="ny-wordpress-password">{copy.tokenLabel}</label>
          <Input id="ny-wordpress-password" type="password" autoComplete="off" placeholder="xxxx xxxx xxxx xxxx xxxx xxxx" value={password} onChange={(event) => setPassword(event.target.value)} minLength={16} maxLength={200} required/>
        </div>
        <div className="ny-settings-actions">
          {state.connected && <Button onClick={() => { setEditing(false); setPassword('') }}>Batal</Button>}
          <Button type="submit" variant="primary" disabled={busy || !url.trim() || !username.trim() || password.trim().length < 16}>{busy ? 'Memeriksa…' : 'Hubungkan'}</Button>
        </div>
      </form>
      : <>
        <div className="ny-field">
          <span className="ny-label">Status publikasi</span>
          <Select className="ny-field-select" label="Status publikasi" value={state.postStatus} disabled={busy} onValueChange={(value) => setPostStatus(value as PostStatus)}
            options={(['draft', 'publish'] as const).map((value) => ({ value, label: POST_STATUS_LABEL[value], textValue: POST_STATUS_LABEL[value] }))}/>
        </div>
        <label className="ny-check">
          <input type="checkbox" checked={state.autoPost} disabled={busy} onChange={(event) => toggleAutoPost(event.target.checked)}/>
          <span className="ny-check-text">Kirim otomatis ke {copy.name} setiap artikel blog selesai</span>
        </label>
        <div className="ny-settings-key">
          <span className="ny-content-dim">Kata sandi <span className="ny-num">····{state.hint}</span></span>
          <div className="ny-settings-actions">
            <Button onClick={startEditing}>Ganti akun</Button>
            <Button variant="danger" disabled={busy} onClick={() => { setMessage(undefined); setConfirming(true) }}>Putuskan</Button>
          </div>
        </div>
      </>}
    <SettingsMessage message={confirming ? undefined : message}/>
    {confirming && <ConfirmDialog tone="danger" title="Putuskan WordPress?" confirmLabel="Putuskan" busy={busy} error={message && !message.ok ? message.text : undefined}
      description="Artikel blog tidak akan dikirim ke sana lagi."
      onCancel={() => { setConfirming(false); setMessage(undefined) }} onConfirm={() => void disconnect()}/>}
  </div>
}
