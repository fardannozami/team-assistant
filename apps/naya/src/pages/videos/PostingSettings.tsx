import { ExternalLink, TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, CARD_ICON, ConfirmDialog, Input } from '../../components/ny-ui/index.ts'
import { PLATFORM_COPY } from './content-labels.ts'
import { useSettingsSave } from './settings-save.ts'
import { SettingsMessage } from './SettingsMessage.tsx'
import { PLATFORMS, send, type Platform, type VideoSettings } from './video-model.ts'

/** WordPress has its own panel (WordPressSettings): an address, a username and an Application Password. */
type SocialPlatform = Exclude<Platform, 'wordpress'>

const AUTO_FIELD: Record<SocialPlatform, string> = { instagram: 'instagramAutoPost', facebook: 'facebookAutoPost' }
const TOKEN_FIELD: Record<SocialPlatform, string> = { instagram: 'instagramAccessToken', facebook: 'facebookPageToken' }

/**
 * Where finished posts and reels are posted (Instagram or a Facebook Page), inside its accordion on Konten:
 * an access token, which the API checks with Meta and stores encrypted, and whether every finished reel is
 * posted right away.
 */
export function PostingSettings({ platform, current, onSaved }: { platform: SocialPlatform; current: VideoSettings; onSaved: (settings: VideoSettings) => void }) {
  const [editing, setEditing] = useState(false)
  const [token, setToken] = useState('')
  const [confirming, setConfirming] = useState(false)
  const { busy, message, setMessage, run } = useSettingsSave(onSaved)
  const state = current[platform]
  const copy = PLATFORM_COPY[platform]
  const account = platform === 'instagram' ? `@${state.account ?? '…'}` : state.account ?? 'Halaman Facebook'
  const fieldId = `ny-${platform}-token`

  const connect = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(send<VideoSettings>('PUT', '/api/videos/settings', { [TOKEN_FIELD[platform]]: token }), `${copy.name} terhubung.`)) {
      setToken('')
      setEditing(false)
    }
  }
  const disconnect = async () => {
    if (await run(send<VideoSettings>('DELETE', `/api/videos/settings/${platform}`), `${copy.name} diputus.`)) setConfirming(false)
  }
  const toggleAutoPost = (autoPost: boolean) =>
    void run(send<VideoSettings>('PUT', '/api/videos/settings', { [AUTO_FIELD[platform]]: autoPost }), autoPost ? `Video yang selesai akan langsung diposting ke ${copy.name}.` : 'Posting otomatis dimatikan.')

  return <div className="ny-settings-body">
    {!state.available && <p className="ny-content-error"><TriangleAlert {...CARD_ICON}/><span>Server belum mengatur <code>API_PUBLIC_URL</code>, jadi {copy.name} tidak bisa mengambil gambar atau videonya. Minta admin server mengisinya.</span></p>}
    {state.connected && <p className="ny-settings-account"><span className="ny-content-dim">Akun</span> <strong>{account}</strong></p>}
    <p className="ny-settings-text">{copy.about} <a className="ny-content-link" href={PLATFORMS[platform].docs} target="_blank" rel="noopener">Cara membuat token<ExternalLink {...CARD_ICON}/><span className="ny-sr-only"> (tab baru)</span></a>. Token disimpan terenkripsi.</p>
    {editing || !state.connected
      ? <form className="ny-settings-form" onSubmit={connect}>
        <div className="ny-field">
          <label className="ny-label" htmlFor={fieldId}>{copy.tokenLabel}</label>
          <Input id={fieldId} type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} minLength={20} maxLength={1000} required/>
        </div>
        <div className="ny-settings-actions">
          {state.connected && <Button onClick={() => { setEditing(false); setToken('') }}>Batal</Button>}
          <Button type="submit" variant="primary" disabled={busy || token.trim().length < 20}>{busy ? 'Memeriksa…' : 'Hubungkan'}</Button>
        </div>
      </form>
      : <>
        <label className="ny-check">
          <input type="checkbox" checked={state.autoPost} disabled={busy || !state.available} onChange={(event) => toggleAutoPost(event.target.checked)}/>
          <span className="ny-check-text">Posting otomatis ke {copy.name} setiap video Reels selesai, dengan caption-nya (post sosmed diposting lewat tombolnya)</span>
        </label>
        <div className="ny-settings-key">
          <span className="ny-content-dim">Token <span className="ny-num">····{state.hint}</span></span>
          <div className="ny-settings-actions">
            <Button onClick={() => { setEditing(true); setMessage(undefined) }}>Ganti token</Button>
            <Button variant="danger" disabled={busy} onClick={() => { setMessage(undefined); setConfirming(true) }}>Putuskan</Button>
          </div>
        </div>
      </>}
    <SettingsMessage message={confirming ? undefined : message}/>
    {confirming && <ConfirmDialog tone="danger" title={`Putuskan ${copy.name}?`} confirmLabel="Putuskan" busy={busy} error={message && !message.ok ? message.text : undefined}
      description={`Video tidak akan diposting otomatis ke ${copy.name} lagi.`}
      onCancel={() => { setConfirming(false); setMessage(undefined) }} onConfirm={() => void disconnect()}/>}
  </div>
}
