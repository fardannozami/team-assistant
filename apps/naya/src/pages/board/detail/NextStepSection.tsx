import { Code, Palette } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Button, CONTROL_ICON, SelectField } from '../../../components/ny-ui/index.ts'
import { NEXT_LABEL, POOL_LABEL, PRESENCE_LABEL } from '../../../format.ts'
import { loadSnapshot } from '../../../request-state.ts'
import type { Checklist, Member, NayaPool, NextPlan } from '../../../types.ts'
import type { Mutate, Notice } from './detail-types.ts'
import { useDraft } from './draft-context.ts'
import { canContinue } from './detail-model.ts'
import { PicPicker } from './PicPicker.tsx'

type Step = Exclude<NayaPool, 'review'>

/**
 * "Langkah Berikutnya" in the rail (§4.6): who continues the card after review, and, once the card is
 * done, the buttons that send it on to a designer or a developer (an AI agent drafts the requirement
 * first). PM/Admin (`can.instruct`) may change the team and the member or end the card with the agent;
 * the lead of that team may change the member. The same requests as the legacy NextPlanBox and
 * ContinueActions (`POST …/next`, `POST …/continue`), on Radix selects and lucide icons.
 */
export function NextStepSection({ checklist, people, canPlan, isLead, canAssign, mutate, onOpenTask }: {
  checklist: Checklist
  people: Member[]
  canPlan: boolean
  isLead: boolean
  canAssign: boolean
  mutate: Mutate
  onOpenTask: (id: string) => void
}) {
  const { next } = checklist
  const [notice, setNotice] = useState<Notice>()
  if (!next && !checklist.continuedTo) return null
  const plan = async (body: PlanChange) => {
    setNotice(undefined)
    const result = await mutate('next', body)
    if (!result.ok) setNotice({ ok: false, text: result.message })
  }
  return <section className="ny-rail-section" aria-labelledby="ny-next-title">
    <h3 id="ny-next-title" className="ny-rail-title">Langkah Berikutnya</h3>
    {next && <PlanEditor next={next} people={people} canPlan={canPlan} isLead={isLead} onChange={plan}/>}
    {checklist.continuedTo
      ? <p className="ny-hint">Dilanjutkan ke <b>{POOL_LABEL[checklist.continuedStep ?? 'design']}</b> sebagai kartu <button type="button" className="ny-link-button ny-mono" onClick={() => onOpenTask(checklist.continuedTo!)}>#{checklist.continuedTo}</button>.
        {' '}AI menyusun {checklist.continuedStep === 'development' ? 'PRD' : 'design requirement'} dari hasil ini, lalu {POOL_LABEL[checklist.continuedStep ?? 'design'].toLowerCase()} yang paling tersedia menerimanya.</p>
      : canContinue(checklist, canAssign) && <ContinueActions checklist={checklist} mutate={mutate}/>}
    {notice && <p className="ny-form-error" role="alert">{notice.text}</p>}
  </section>
}

type PlanChange = { step?: NextPlan['step']; pic: string | null }

/**
 * The team after review and its member. Each saves on change and waits on its own ("Menyimpan…" on that field
 * only); the other one is locked meanwhile, since a member belongs to the team being changed.
 */
function PlanEditor({ next, people, canPlan, isLead, onChange }: { next: NextPlan; people: Member[]; canPlan: boolean; isLead: boolean; onChange: (body: PlanChange) => Promise<void> }) {
  const [saving, setSaving] = useState<'step' | 'pic'>()
  const save = async (field: 'step' | 'pic', body: PlanChange) => {
    setSaving(field)
    try { await onChange(body) } finally { setSaving(undefined) }
  }
  const choose = canPlan && <SelectField label="Setelah review" value={next.step} disabled={saving === 'pic'} onValueChange={(step) => save('step', { step: step as NextPlan['step'], pic: null })}
    options={(['development', 'design', 'none'] as const).map((step) => ({ value: step, label: NEXT_LABEL[step] }))}/>
  if (next.step === 'none') {
    return <>
      {choose}
      <p className="ny-hint">Cukup sampai agent: setelah semua item Selesai, kartu ditutup tanpa diserahkan ke Designer atau Developer.{canPlan ? '' : ' Bisa diubah oleh PM/Admin.'}</p>
    </>
  }
  const step = next.step
  const team = people.filter((member) => member.pool === step)
  const who = next.suggested ? `${next.suggested.name} (${PRESENCE_LABEL[next.suggested.presence]})` : `belum ada ${POOL_LABEL[step].toLowerCase()} yang tersedia`
  return <>
    {choose}
    {canPlan || isLead
      ? <PicPicker label={POOL_LABEL[step]} value={next.pic} people={team} autoPool={step} disabled={saving === 'step'} onChange={(pic) => save('pic', { pic })}/>
      : <p className="ny-hint">Dilanjutkan oleh {POOL_LABEL[step]}: <b>{who}</b></p>}
    <p className="ny-hint">{next.pic
      ? `Dipilih: ${who}. Kartu lanjutan langsung diserahkan ke dia.`
      : `Saran saat ini: ${who}, ${POOL_LABEL[step].toLowerCase()} yang paling tersedia. Kalau dibiarkan otomatis, dipilih lagi saat AI selesai menyusun requirement.`}
      {' '}Bisa diubah oleh PM/Admin atau Lead {step === 'design' ? 'Design' : 'Dev'}.</p>
  </>
}

/** Radix Select values cannot be '': "Tanpa repo" travels as this word. */
const NO_REPO = 'none'

/** The GitHub repo a development card works in: a new private repo (default), one the workspace has, or none. */
function RepoSelect({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const [repos, setRepos] = useState<{ fullName: string }[] | null>(null)
  const [failed, setFailed] = useState<string>()
  useEffect(() => {
    let active = true
    void loadSnapshot<{ repos: { fullName: string }[] }>('/api/github/repos').then((next) => {
      if (!active) return
      if (next.status === 'ready') setRepos(next.data.repos)
      else if (next.status === 'failed') setFailed(next.message)
    })
    return () => { active = false }
  }, [])
  return <div className="ny-field">
    <SelectField label="Repo GitHub" value={value || NO_REPO} onValueChange={(next) => onChange(next === NO_REPO ? '' : next)} disabled={disabled}
      status={repos === null && !failed ? 'Memuat daftar repo…' : undefined}
      options={[{ value: 'new', label: 'Buat repo private baru' }, ...(repos ?? []).map((repo) => ({ value: repo.fullName, label: `Lanjut di ${repo.fullName}` })), { value: NO_REPO, label: 'Tanpa repo' }]}/>
    <span className="ny-hint">{failed ? `Daftar repo belum bisa dimuat: ${failed}` : 'Developer yang menerima kartu ini diundang ke repo tersebut dan dikabari alamatnya lewat WhatsApp.'}</span>
  </div>
}

/** After review: send the card on to design or development. */
function ContinueActions({ checklist, mutate }: { checklist: Checklist; mutate: Mutate }) {
  const ids = useId()
  const [step, setStep] = useState<Step | undefined>(checklist.next?.step === 'none' ? undefined : checklist.next?.step)
  const [note, setNote] = useState('')
  const [repo, setRepo] = useState('new')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  useDraft('continue', Boolean(note.trim()))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!step) return
    setBusy(true)
    setNotice(undefined)
    const githubRepo = step === 'development' ? repo : ''
    const result = await mutate('continue', { step, ...(note.trim() ? { note } : {}), ...(githubRepo ? { githubRepo } : {}) })
    setBusy(false)
    if (!result.ok) { setNotice({ ok: false, text: result.message }); return }
    setNotice({ ok: true, text: `Kartu baru dibuat untuk ${POOL_LABEL[step]}. AI menyusun requirement-nya dulu.${githubRepo ? ' Developer-nya diundang ke repo GitHub saat kartu sampai ke dia.' : ''}` })
    setStep(undefined); setNote(''); setRepo('new')
  }
  return <div className="ny-continue">
    <p className="ny-hint">Butuh dikerjakan tim? AI menyusun requirement dari hasil yang sudah Anda setujui, lalu menyerahkannya ke anggota yang tersedia (prioritas yang santai).</p>
    <div className="ny-button-row">
      <Button pressed={step === 'design'} disabled={busy} icon={<Palette {...CONTROL_ICON}/>} onClick={() => setStep(step === 'design' ? undefined : 'design')}>Lanjutkan ke Designer</Button>
      <Button pressed={step === 'development'} disabled={busy} icon={<Code {...CONTROL_ICON}/>} onClick={() => setStep(step === 'development' ? undefined : 'development')}>Lanjutkan ke Developer</Button>
    </div>
    {step && <form className="ny-form" onSubmit={submit}>
      <div className="ny-field">
        <label className="ny-label" htmlFor={`${ids}-note`}>Catatan untuk {POOL_LABEL[step].toLowerCase()} <span className="ny-hint-inline">(opsional)</span></label>
        <textarea id={`${ids}-note`} className="ny-textarea" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} readOnly={busy} data-locked={busy || undefined}
          placeholder={step === 'design' ? 'mis. Fokus versi mobile, ikuti warna brand klien' : 'mis. Pakai stack yang sama dengan proyek X'}/>
      </div>
      {step === 'development' && <RepoSelect value={repo} onChange={setRepo} disabled={busy}/>}
      <div className="ny-form-actions ny-form-actions--start">
        <Button type="submit" variant="primary" loading={busy} loadingLabel="Membuat kartu…">{`Buat kartu untuk ${POOL_LABEL[step]}`}</Button>
        <Button disabled={busy} onClick={() => setStep(undefined)}>Batal</Button>
      </div>
    </form>}
    {notice && <p className={notice.ok ? 'ny-form-success' : 'ny-form-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
  </div>
}
