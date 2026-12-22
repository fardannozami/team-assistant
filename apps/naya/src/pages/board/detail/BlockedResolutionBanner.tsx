import { CircleAlert, RefreshCw, TriangleAlert, CircleX } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { withImageMarkers } from '@repo/shared/naya-images'
import { Button, CONTROL_ICON } from '../../../components/ny-ui/index.ts'
import { useImageAttachments } from '../../../image-attachments.ts'
import type { TaskDetail } from '../../../types.ts'
import { BLOCKED_TITLE, blockedKind, type BlockedKind } from '../board-model.ts'
import { AttachImages } from './AttachImages.tsx'
import { blockedNote, RETRY_DONE, WAITING_FOR_REVIEWER } from './detail-model.ts'
import { useDraft } from './draft-context.ts'
import type { Mutate, Notice } from './detail-types.ts'

/** What each kind tells the person, under its title (G-03). */
const EXPLAIN: Record<BlockedKind, string> = {
  failed: 'Agent berhenti karena error. Perbaiki penyebabnya atau beri arahan, lalu lanjutkan.',
  rejected: 'Ditolak oleh anggota tim. Tulis arahan untuk pengerjaan ulang bila perlu, lalu lanjutkan.',
  'needs-answer': 'Agent menunggu masukan. Jawab yang ditanyakan, lalu lanjutkan.',
}

/**
 * The card is `blocked` (§4.6, G-03): one of three banners, each with its title and icon (not colour alone).
 * "Agent gagal · Perlu tindakan" shows `lastError` in monospace; "Ditolak · Perlu arahan" and "Butuh jawaban
 * Anda" quote the last BLOCKED note. A reviewer (`can.review`) gets "Jawab & Lanjutkan" (`POST …/retry`,
 * answer optional); everyone else sees "Menunggu arahan PM/Admin" and no form (G-04: retry is refused for them).
 * Until the detail has loaded there is only a neutral "Tertahan" (the list never knows the kind, G-02).
 */
export function BlockedResolutionBanner({ detail, canRetry, mutate }: { detail: Pick<TaskDetail, 'lastError' | 'comments'> | null; canRetry: boolean; mutate: Mutate }) {
  if (!detail) return <section className="ny-blocked" data-kind="unknown" aria-label="Tertahan">
    <h3 className="ny-blocked-title"><TriangleAlert {...CONTROL_ICON}/>Tertahan</h3>
  </section>
  const kind = blockedKind(detail)
  const note = blockedNote(detail.comments)
  const Icon = kind === 'failed' ? CircleAlert : kind === 'rejected' ? CircleX : TriangleAlert
  return <section className="ny-blocked" data-kind={kind} aria-label={BLOCKED_TITLE[kind]}>
    <h3 className="ny-blocked-title"><Icon {...CONTROL_ICON}/>{BLOCKED_TITLE[kind]}</h3>
    <p className="ny-blocked-text">{EXPLAIN[kind]}</p>
    {kind === 'failed' && <pre className="ny-blocked-error">{detail.lastError}</pre>}
    {kind !== 'failed' && note && <blockquote className="ny-blocked-note">{note}</blockquote>}
    {canRetry ? <ResumeForm mutate={mutate}/> : <p className="ny-blocked-wait">{WAITING_FOR_REVIEWER}</p>}
  </section>
}

/** "Jawab & Lanjutkan": the optional answer reaches the agent with the retry, as a note on the card it reads. */
function ResumeForm({ mutate }: { mutate: Mutate }) {
  const ids = useId()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const images = useImageAttachments()
  const answered = Boolean(answer.trim() || images.ids.length)
  useDraft('retry', answered)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setNotice(undefined)
    const reply = withImageMarkers(answer.trim(), images.ids)
    const result = await mutate('retry', reply ? { note: reply } : {})
    setBusy(false)
    if (!result.ok) { setNotice({ ok: false, text: result.message }); return }
    setNotice({ ok: true, text: RETRY_DONE })
    setAnswer('')
    images.clear()
  }
  return <form className="ny-form ny-blocked-form" onSubmit={submit}>
    <div className="ny-field">
      <label className="ny-label" htmlFor={`${ids}-answer`}>Jawaban untuk agent <span className="ny-hint-inline">(opsional)</span></label>
      <textarea id={`${ids}-answer`} className="ny-textarea" value={answer} onChange={(event) => setAnswer(event.target.value)} onPaste={images.onPaste} maxLength={3600} rows={3}
        placeholder="mis. Target audiens: pemilik UMKM retail di Jawa Timur" readOnly={busy} data-locked={busy || undefined}/>
    </div>
    <AttachImages attachments={images} disabled={busy}/>
    <div className="ny-form-actions ny-form-actions--start">
      <Button type="submit" variant="primary" icon={<RefreshCw {...CONTROL_ICON}/>} disabled={images.busy} loading={busy} loadingLabel="Mengirim…">
        {answered ? 'Jawab & Lanjutkan' : 'Lanjutkan tanpa jawaban'}
      </Button>
    </div>
    {notice && <p className={notice.ok ? 'ny-form-success' : 'ny-form-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
  </form>
}
