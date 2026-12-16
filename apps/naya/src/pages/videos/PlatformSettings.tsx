import { RefreshCw } from 'lucide-react'
import { Accordion, Badge, Button, CONTROL_ICON, Skeleton } from '../../components/ny-ui/index.ts'
import { StatePanel } from '../../design/ny-ui.tsx'
import { connectionOf } from './content-model.ts'
import { PostingSettings } from './PostingSettings.tsx'
import { voiceReady, type VideoSettings } from './video-model.ts'
import { VoiceSettings } from './VoiceSettings.tsx'
import { WordPressSettings } from './WordPressSettings.tsx'

/**
 * "Pengaturan platform" on Konten (Fase 5B, R-F5 (5)): Suara, WordPress, Instagram and Facebook as closed
 * accordions, each with its connection badge in the header. Independent of the kind chosen in the form
 * (it no longer swaps panels), and never silently empty: loading shows placeholders, a failed read says so
 * with "Coba lagi".
 */
export function PlatformSettings({ settings, pending, failure, retrying, onRetry, onSaved }: {
  settings?: VideoSettings
  pending: boolean
  failure?: string
  retrying: boolean
  onRetry: () => void
  onSaved: (settings: VideoSettings) => void
}) {
  let body
  if (settings) {
    const voice = voiceReady(settings)
    const badge = (platform: 'wordpress' | 'instagram' | 'facebook') => {
      const connection = connectionOf(settings, platform)
      return <Badge tone={connection.tone}>{connection.label}</Badge>
    }
    body = <div className="ny-settings-list">
      <Accordion title="Suara Reels" meta={<Badge tone={voice ? 'success' : 'warning'}>{voice ? 'Siap' : 'Kunci belum diisi'}</Badge>}>
        <VoiceSettings current={settings} onSaved={onSaved}/>
      </Accordion>
      <Accordion title="WordPress" meta={badge('wordpress')}>
        <WordPressSettings current={settings} onSaved={onSaved}/>
      </Accordion>
      <Accordion title="Instagram" meta={badge('instagram')}>
        <PostingSettings platform="instagram" current={settings} onSaved={onSaved}/>
      </Accordion>
      <Accordion title="Facebook" meta={badge('facebook')}>
        <PostingSettings platform="facebook" current={settings} onSaved={onSaved}/>
      </Accordion>
    </div>
  } else if (pending) {
    body = <div className="ny-settings-list ny-settings-list--loading" aria-hidden="true">
      {['Suara Reels', 'WordPress', 'Instagram', 'Facebook'].map((name) => <span key={name} className="ny-settings-skeleton"><Skeleton width="40%" height={12}/><Skeleton width="72px" height={16}/></span>)}
    </div>
  } else {
    body = <StatePanel title="Pengaturan belum bisa dimuat" tone="danger" alert
      action={<Button onClick={onRetry} disabled={retrying} aria-busy={retrying || undefined} icon={<RefreshCw {...CONTROL_ICON} className={retrying ? 'ny-spin' : undefined}/>}>{retrying ? 'Memuat…' : 'Coba lagi'}</Button>}>
      {failure || 'API daily tidak bisa dihubungi.'} Suara, WordPress, Instagram, dan Facebook belum bisa diatur, dan tombol posting di daftar konten disembunyikan sampai pengaturan terbaca.
    </StatePanel>
  }
  return <section className="ny-content-panel ny-settings" aria-labelledby="ny-settings-title" aria-busy={pending || undefined}>
    <div className="ny-content-panel-head">
      <h2 id="ny-settings-title" className="ny-content-panel-title">Pengaturan platform</h2>
      <p className="ny-content-panel-lead">Suara untuk Reels dan akun tujuan posting. Berlaku untuk semua jenis konten.</p>
    </div>
    {body}
  </section>
}
