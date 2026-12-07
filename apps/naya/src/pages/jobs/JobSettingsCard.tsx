import { useState } from 'react'
import { formatRelative } from '../../format.ts'
import { usePolling } from '../../polling.ts'
import { LoadingState } from '../../ui.tsx'
import { send } from '../videos/video-model.ts'
import type { JobSettings } from './job-model.ts'

// Who the proposals are written for and how: the profile (experience, rate, portfolio links) and the
// house rules for a proposal. Claude reads both for every analysis.

function Form({ settings, onSaved }: { settings: JobSettings; onSaved: (next: JobSettings) => void }) {
  const [profile, setProfile] = useState(settings.profile)
  const [rules, setRules] = useState(settings.proposalRules || settings.defaultProposalRules)
  const [busy, setBusy] = useState(false)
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
  return <div className="instruction-form">
    <label className="field-label" htmlFor="job-profile">Profil, rate & portfolio</label>
    <textarea id="job-profile" className="job-long" maxLength={8000} value={profile} onChange={(event) => setProfile(event.target.value)}
      placeholder={'mis. Senior UI/UX Designer 7+ tahun, Upwork Top Rated, JSS 97%, rate $17/jam.\nKeahlian: SaaS dashboard, landing page, design system, Figma prototyping.\nPortfolio:\n- Dashboard: https://…\n- Landing page: https://…'}/>
    <label className="field-label" htmlFor="job-rules">Standar proposal</label>
    <textarea id="job-rules" className="job-long" maxLength={5000} value={rules} onChange={(event) => setRules(event.target.value)}/>
    {rules !== settings.defaultProposalRules && <button type="button" className="link-button" onClick={() => setRules(settings.defaultProposalRules)}>Kembalikan standar bawaan</button>}
    <div className="job-actions"><button type="button" className="primary-button" disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
    {settings.updatedAt && <p className="small-note muted">Terakhir diubah {settings.updatedBy ? `oleh ${settings.updatedBy} ` : ''}{formatRelative(settings.updatedAt)}.</p>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </div>
}

export function JobSettingsCard() {
  const request = usePolling<JobSettings>('/api/jobs/settings', 0)
  const [saved, setSaved] = useState<JobSettings>()
  const settings = saved ?? (request.status === 'ready' ? request.data : undefined)
  return <section className="card job-form-card" aria-labelledby="job-settings-title">
    <h2 id="job-settings-title">Pengaturan Job Analyzer</h2>
    <p className="muted">Claude memakai profil ini untuk menilai kecocokan skill dan portfolio, lalu menulis proposal sesuai standarnya. Berlaku untuk seluruh workspace.</p>
    {request.status === 'pending' && !saved && <LoadingState message="Memuat pengaturan…"/>}
    {request.status === 'failed' && !saved && <p className="form-error" role="alert">{request.message}</p>}
    {settings && <Form settings={settings} onSaved={setSaved}/>}
  </section>
}
