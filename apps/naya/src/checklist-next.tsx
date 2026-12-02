import { useState, type FormEvent } from 'react'
import { AUTO } from './checklist-pic.ts'
import { PicSelect } from './checklist-pic-select.tsx'
import { NEXT_LABEL, POOL_LABEL, PRESENCE_LABEL } from './format.ts'
import type { Checklist, Member, NayaPool, NextPlan } from './types.ts'

/**
 * Who continues the card after review: a designer or developer, by default the most available (idle
 * first). PM/Admin may change the team and the member, or end the card with the agent; the lead of
 * that team the member.
 */
export function NextPlanBox({ next, people: list, canPlan, isLead, onChange }: { next: NextPlan; people: Member[]; canPlan: boolean; isLead: boolean; onChange: (body: { step?: NextPlan['step']; pic: string | null }) => void }) {
  const choose = canPlan && <label className="select-label">Setelah review <select value={next.step} onChange={(event) => onChange({ step: event.target.value as NextPlan['step'], pic: null })}>
    {(['development', 'design', 'none'] as const).map((step) => <option key={step} value={step}>{NEXT_LABEL[step]}</option>)}
  </select></label>
  if (next.step === 'none') {
    return <div className="continue-box">
      <p className="eyebrow">LANJUTAN SETELAH REVIEW</p>
      {choose}
      <p className="small-note">Cukup sampai agent: setelah semua item Selesai, kartu ditutup tanpa diserahkan ke Designer atau Developer.{canPlan ? '' : ' Bisa diubah oleh PM/Admin.'}</p>
    </div>
  }
  const step = next.step
  const team = list.filter((member) => member.pool === step)
  const who = next.suggested ? `${next.suggested.name} (${PRESENCE_LABEL[next.suggested.presence]})` : `belum ada ${POOL_LABEL[step].toLowerCase()} yang tersedia`
  return <div className="continue-box">
    <p className="eyebrow">LANJUTAN SETELAH REVIEW</p>
    {choose}
    {canPlan || isLead
      ? <PicSelect label={POOL_LABEL[step]} value={next.pic} people={team} autoPool={step} onChange={(pic) => onChange({ pic: pic === AUTO ? null : pic })}/>
      : <p className="small-note">Dilanjutkan oleh {POOL_LABEL[step]}: <b>{who}</b></p>}
    <p className="small-note">{next.pic
      ? `Dipilih: ${who}. Kartu lanjutan langsung diserahkan ke dia.`
      : `Saran saat ini: ${who}, ${POOL_LABEL[step].toLowerCase()} yang paling tersedia. Kalau dibiarkan otomatis, dipilih lagi saat AI selesai menyusun requirement.`}
      {' '}Bisa diubah oleh PM/Admin atau Lead {step === 'design' ? 'Design' : 'Dev'}.</p>
  </div>
}

/** After review: send the card on to design or development (an AI agent drafts the requirement first). */
export function ContinueActions({ checklist, onContinue }: { checklist: Checklist; onContinue: (step: Exclude<NayaPool, 'review'>, note: string) => Promise<boolean> }) {
  const [step, setStep] = useState<Exclude<NayaPool, 'review'> | undefined>(checklist.next?.step === 'none' ? undefined : checklist.next?.step)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  if (checklist.continuedTo) {
    return <p className="file-notice">Dilanjutkan ke <b>{POOL_LABEL[checklist.continuedStep ?? 'design']}</b> sebagai kartu <span className="mono">#{checklist.continuedTo}</span>. AI menyusun {checklist.continuedStep === 'development' ? 'PRD' : 'design requirement'} dari hasil ini, lalu {POOL_LABEL[checklist.continuedStep ?? 'design'].toLowerCase()} yang paling tersedia menerimanya.</p>
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!step) return
    setBusy(true)
    if (await onContinue(step, note)) { setStep(undefined); setNote('') }
    setBusy(false)
  }
  return <div className="continue-box">
    <p className="eyebrow">LANGKAH BERIKUTNYA</p>
    <p className="small-note">Butuh dikerjakan tim? AI menyusun requirement dari hasil yang sudah Anda setujui, lalu menyerahkannya ke anggota yang tersedia (prioritas yang santai).</p>
    <div className="review-actions">
      <button type="button" className="secondary-button" aria-pressed={step === 'design'} onClick={() => setStep(step === 'design' ? undefined : 'design')}>🎨 Lanjut ke Designer</button>
      <button type="button" className="secondary-button" aria-pressed={step === 'development'} onClick={() => setStep(step === 'development' ? undefined : 'development')}>💻 Lanjut ke Developer</button>
    </div>
    {step && <form className="review-form" onSubmit={submit}>
      <label className="field-label" htmlFor="continue-note">Catatan untuk {POOL_LABEL[step].toLowerCase()} (opsional)</label>
      <textarea id="continue-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} placeholder={step === 'design' ? 'mis. Fokus versi mobile, ikuti warna brand klien' : 'mis. Pakai stack yang sama dengan proyek X'}/>
      <div className="review-actions"><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Membuat kartu…' : `Buat kartu untuk ${POOL_LABEL[step]}`}</button><button type="button" className="secondary-button" onClick={() => setStep(undefined)}>Batal</button></div>
    </form>}
  </div>
}
