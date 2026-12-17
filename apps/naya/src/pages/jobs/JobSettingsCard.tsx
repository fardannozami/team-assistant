import { LoaderCircle, RefreshCw, RotateCcw, Save } from 'lucide-react'
import { useState } from 'react'
import { Button, ConfirmDialog, CONTROL_ICON, Skeleton } from '../../components/ny-ui/index.ts'
import { StatePanel } from '../../design/ny-ui.tsx'
import { formatDateTime, formatRelative } from '../../format.ts'
import { usePolling } from '../../polling.ts'
import { send } from '../videos/video-model.ts'
import type { JobSettings } from './job-model.ts'

// Pengaturan (Fase 5C, §5.4): who the proposals are written for and how, the profile (experience, rate,
// portfolio links) and the house rules for a proposal. Claude reads both for every analysis. GET once, PUT
// /api/jobs/settings { profile ≤ 8000, proposalRules ≤ 5000 } as before.

const PROFILE_MAX = 8000
const RULES_MAX = 5000

function Form({ settings, onSaved }: { settings: JobSettings; onSaved: (next: JobSettings) => void }) {
  const [profile, setProfile] = useState(settings.profile)
  const [rules, setRules] = useState(settings.proposalRules || settings.defaultProposalRules)
  const [busy, setBusy] = useState(false)
  const [confirmDefault, setConfirmDefault] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const save = async () => {
    setBusy(true)
    setMessage(undefined)
    const result = await send<JobSettings>('PUT', '/api/jobs/settings', { profile, proposalRules: rules })
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    onSaved(result.data)
    setMessage({ ok: true, text: 'Tersimpan. Berlaku untuk analisis berikutnya.' })
  }
  const changed = profile !== settings.profile || rules !== (settings.proposalRules || settings.defaultProposalRules)
  return <div className="ny-form">
    <div className="ny-field">
      <div className="ny-label-row">
        <label className="ny-label" htmlFor="ny-job-profile">Profil, tarif & portofolio</label>
        <span className="ny-hint ny-num" aria-hidden="true">{profile.length.toLocaleString('id-ID')}/{PROFILE_MAX.toLocaleString('id-ID')}</span>
      </div>
      <textarea id="ny-job-profile" className="ny-textarea ny-job-long" rows={9} maxLength={PROFILE_MAX} value={profile} onChange={(event) => setProfile(event.target.value)}
        placeholder={'mis. Senior UI/UX Designer 7+ tahun, Upwork Top Rated, JSS 97%, tarif $17/jam.\nKeahlian: dashboard SaaS, landing page, design system, prototipe Figma.\nPortofolio:\n- Dashboard: https://…\n- Landing page: https://…'}/>
    </div>
    <div className="ny-field">
      <div className="ny-label-row">
        <label className="ny-label" htmlFor="ny-job-rules">Standar proposal</label>
        <span className="ny-hint ny-num" aria-hidden="true">{rules.length.toLocaleString('id-ID')}/{RULES_MAX.toLocaleString('id-ID')}</span>
      </div>
      <textarea id="ny-job-rules" className="ny-textarea ny-job-long" rows={9} maxLength={RULES_MAX} value={rules} onChange={(event) => setRules(event.target.value)}/>
    </div>
    {message && <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    <div className="ny-job-settings-foot">
      {settings.updatedAt && <p className="ny-hint" title={formatDateTime(settings.updatedAt)}>Terakhir diubah {settings.updatedBy ? `oleh ${settings.updatedBy} ` : ''}{formatRelative(settings.updatedAt)}.</p>}
      <div className="ny-form-actions">
        {rules !== settings.defaultProposalRules && <Button icon={<RotateCcw {...CONTROL_ICON}/>} onClick={() => setConfirmDefault(true)} disabled={busy}>Kembalikan bawaan</Button>}
        <Button variant="primary" onClick={save} disabled={busy} aria-busy={busy || undefined} icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Save {...CONTROL_ICON}/>}>
          {busy ? 'Menyimpan…' : 'Simpan Pengaturan'}
        </Button>
      </div>
    </div>
    {changed && !busy && <p className="ny-hint ny-job-unsaved" role="status">Ada perubahan yang belum disimpan.</p>}
    {confirmDefault && <ConfirmDialog title="Kembalikan standar proposal bawaan?" description="Teks standar proposal di form diganti dengan standar bawaan. Perubahan baru berlaku setelah Anda menekan Simpan Pengaturan."
      confirmLabel="Kembalikan bawaan" onConfirm={() => { setRules(settings.defaultProposalRules); setConfirmDefault(false) }} onCancel={() => setConfirmDefault(false)}/>}
  </div>
}

/** Placeholder of the two text areas while the settings load. */
function SettingsSkeleton() {
  return <div className="ny-form" aria-hidden="true">
    {[0, 1].map((at) => <div key={at} className="ny-field"><Skeleton width="34%" height={12}/><Skeleton width="100%" height={160}/></div>)}
    <div className="ny-form-actions"><Skeleton width="148px" height={32}/></div>
  </div>
}

export function JobSettingsCard() {
  const request = usePolling<JobSettings>('/api/jobs/settings', 0)
  const [saved, setSaved] = useState<JobSettings>()
  const settings = saved ?? (request.status === 'ready' ? request.data : undefined)
  return <section className="ny-content-panel ny-job-settings" aria-labelledby="ny-job-settings-title" aria-busy={(!settings && request.status === 'pending') || undefined}>
    <div className="ny-content-panel-head">
      <h2 id="ny-job-settings-title" className="ny-content-panel-title">Pengaturan Job Analyzer</h2>
      <p className="ny-content-panel-lead">Claude memakai profil ini untuk menilai kecocokan keahlian dan portofolio, lalu menulis proposal sesuai standarnya. Berlaku untuk seluruh workspace.</p>
    </div>
    {!settings && request.status === 'pending' && <><p className="ny-sr-only" role="status">Memuat pengaturan…</p><SettingsSkeleton/></>}
    {!settings && request.status === 'failed' && <StatePanel title="Pengaturan belum bisa dimuat" tone="danger" alert
      action={<Button onClick={request.refresh} disabled={request.refreshing} icon={<RefreshCw {...CONTROL_ICON} className={request.refreshing ? 'ny-spin' : undefined}/>}>Coba lagi</Button>}>
      {request.message || 'API daily tidak bisa dihubungi.'}
    </StatePanel>}
    {settings && <Form settings={settings} onSaved={setSaved}/>}
  </section>
}
