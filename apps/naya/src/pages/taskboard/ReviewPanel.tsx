import { useState, type FormEvent } from 'react'
import { withImageMarkers } from '@repo/shared/naya-images'
import { apiPost, useMe } from '../../access.ts'
import { ImageAttachField } from '../../image-attach.tsx'
import { useImageAttachments } from '../../image-attachments.ts'
import type { Task } from '../../types.ts'
import type { BlockedBy } from './task-labels.ts'

// Approving and feedback happen per item in the checklist; rejecting stops the whole card.
type ReviewMode = 'reject'
// Comments are for the team only (kept in Naya; the agent never reads them). The agent hears from
// people through the checklist's Feedback, or through "Jawab & lanjutkan" on a blocked card.
const REVIEW: Record<ReviewMode, { label: string; field: string; required: boolean; submit: string; done: string }> = {
  reject: { label: '✕ Tolak seluruh kartu', field: 'Alasan penolakan (wajib)', required: true, submit: 'Tolak', done: 'Ditolak. Alasan Anda tercatat untuk agent.' },
}

/** Reject the whole card (with the required note), answer and resume a blocked task, and comment to the team, as the signed-in person. */
export function ReviewPanel({ task, status, blocked, onDone }: { task: Task; status: string; blocked?: BlockedBy; onDone: () => void }) {
  const me = useMe()
  const [mode, setMode] = useState<ReviewMode | undefined>()
  const [note, setNote] = useState('')
  const [comment, setComment] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  // Photos for the agent with a rejection or an answer, and for the team with a comment.
  const noteImages = useImageAttachments()
  const answerImages = useImageAttachments()
  const commentImages = useImageAttachments()
  if (!task.id || !me) return null
  const boardBody = task.board ? { board: task.board } : {}
  const send = async (path: string, body: Record<string, unknown>, done: string) => {
    setBusy(true)
    setMessage(undefined)
    const result = await apiPost(`/api/tasks/${encodeURIComponent(task.id!)}/${path}`, { ...body, ...boardBody })
    setBusy(false)
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return false }
    setMessage({ ok: true, text: done })
    onDone()
    return true
  }
  const submitReview = async (event: FormEvent) => {
    event.preventDefault()
    if (!mode) return
    if (REVIEW[mode].required && !note.trim()) { setMessage({ ok: false, text: 'Catatan wajib diisi.' }); return }
    if (await send(mode, { note: withImageMarkers(note, noteImages.ids) }, REVIEW[mode].done)) { setMode(undefined); setNote(''); noteImages.clear() }
  }
  const submitComment = async (event: FormEvent) => {
    event.preventDefault()
    if (!comment.trim()) return
    if (await send('team-comments', { note: withImageMarkers(comment, commentImages.ids) }, 'Komentar terkirim ke tim.')) { setComment(''); commentImages.clear() }
  }
  const canReview = me.can.review && !['done', 'archived', 'blocked'].includes(status)
  const canRetry = me.can.review && status === 'blocked'
  // Approved too early: the card and its checklist go back to the same PICs, the agent does nothing.
  const canRereview = me.can.review && status === 'done'
  // The answer (optional) reaches the agent with the retry, as a note on the card it reads.
  const resume = async (event: FormEvent) => {
    event.preventDefault()
    const reply = withImageMarkers(answer.trim(), answerImages.ids)
    if (await send('retry', reply ? { note: reply } : {}, 'Tugas dikembalikan ke antrean. Agent akan mengerjakannya lagi.')) { setAnswer(''); answerImages.clear() }
  }
  const modes = Object.keys(REVIEW) as ReviewMode[]
  return <section className="task-section" aria-label="Tindakan">
    <p className="eyebrow">KEPUTUSAN ANDA</p>
    {status === 'blocked' && <p className="file-notice">{blocked === 'rejected'
      ? 'Ditolak oleh anggota tim (alasannya di catatan agent). Tulis arahan untuk pengerjaan ulang bila perlu, lalu "Jawab & lanjutkan".'
      : 'Tertahan: agent gagal (lihat Kenapa tertahan) atau menunggu masukan. Jawab yang diminta agent atau perbaiki penyebabnya, lalu "Jawab & lanjutkan".'}</p>}
    {canRetry && <form className="review-form" onSubmit={resume}>
      <label className="field-label" htmlFor="task-answer">Jawaban untuk agent (opsional)</label>
      <textarea id="task-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} onPaste={answerImages.onPaste} maxLength={3600} placeholder="mis. Target audiens: pemilik UMKM retail di Jawa Timur"/>
      <ImageAttachField attachments={answerImages} disabled={busy}/>
      <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || answerImages.busy}>{busy ? 'Mengirim…' : answer.trim() || answerImages.ids.length ? '↻ Jawab & lanjutkan' : '↻ Lanjutkan tanpa jawaban'}</button></div>
    </form>}
    {canRereview && <div className="review-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => void send('rereview', {}, 'Kartu kembali ke Menunggu review. Checklist-nya bisa diputuskan lagi.')}>↺ Review lagi</button></div>}
    {canReview && <div className="review-actions">{modes.map((item) => <button type="button" key={item} className="secondary-button bad" aria-pressed={mode === item} disabled={busy} onClick={() => { setMode(mode === item ? undefined : item); setMessage(undefined) }}>{REVIEW[item].label}</button>)}</div>}
    {mode && <form className="review-form" onSubmit={submitReview}>
      <label className="field-label" htmlFor="review-note">{REVIEW[mode].field}</label>
      <textarea id="review-note" value={note} onChange={(event) => setNote(event.target.value)} onPaste={noteImages.onPaste} maxLength={3600} required={REVIEW[mode].required} autoFocus/>
      <ImageAttachField attachments={noteImages} disabled={busy}/>
      <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || noteImages.busy}>{busy ? 'Mengirim…' : REVIEW[mode].submit}</button><button type="button" className="secondary-button" onClick={() => setMode(undefined)}>Batal</button></div>
    </form>}
    {me.can.comment && <form className="review-form" onSubmit={submitComment}>
      <label className="field-label" htmlFor="task-comment">Komentar untuk tim (agent tidak membacanya; untuk revisi pakai Feedback di checklist)</label>
      <textarea id="task-comment" value={comment} onChange={(event) => setComment(event.target.value)} onPaste={commentImages.onPaste} maxLength={3600} placeholder="mis. @Rina tolong cek harga di slide 3 sebelum disetujui"/>
      <ImageAttachField attachments={commentImages} disabled={busy}/>
      <div><button type="submit" className="secondary-button" disabled={busy || commentImages.busy || !comment.trim()}>Kirim komentar</button></div>
    </form>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}
