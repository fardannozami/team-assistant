import { useState, type FormEvent } from 'react'
import { apiPost, useMe } from '../../access.ts'
import type { Task } from '../../types.ts'
import type { BlockedBy } from './task-labels.ts'

// Approving and feedback happen per item in the checklist; rejecting stops the whole card.
type ReviewMode = 'reject'
// A comment goes to the agent (Hermes, the worker reads it) or only to the team (kept in Naya).
type CommentTarget = 'agent' | 'team'
const COMMENT: Record<CommentTarget, { tab: string; field: string; placeholder: string; path: string; done: string }> = {
  agent: { tab: '🤖 Ke agent', field: 'Komentar untuk agent (dibaca agent saat mengerjakan)', placeholder: 'mis. Fokus ke distributor di Jabodetabek', path: 'comment', done: 'Komentar terkirim ke agent.' },
  team: { tab: '👥 Ke tim', field: 'Komentar untuk sesama anggota tim (tidak dibaca agent)', placeholder: 'mis. @Rina tolong cek harga di slide 3 sebelum disetujui', path: 'team-comments', done: 'Komentar terkirim ke tim.' },
}
const REVIEW: Record<ReviewMode, { label: string; field: string; required: boolean; submit: string; done: string }> = {
  reject: { label: '✕ Tolak seluruh kartu', field: 'Alasan penolakan (wajib)', required: true, submit: 'Tolak', done: 'Ditolak. Alasan Anda tercatat untuk agent.' },
}

/** Reject the whole card (with the required note), retry a blocked task and comment (to the agent or the team), as the signed-in person. */
export function ReviewPanel({ task, status, blocked, onDone }: { task: Task; status: string; blocked?: BlockedBy; onDone: () => void }) {
  const me = useMe()
  const [mode, setMode] = useState<ReviewMode | undefined>()
  const [note, setNote] = useState('')
  const [comment, setComment] = useState('')
  const [target, setTarget] = useState<CommentTarget>('agent')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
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
    if (await send(mode, { note }, REVIEW[mode].done)) { setMode(undefined); setNote('') }
  }
  const submitComment = async (event: FormEvent) => {
    event.preventDefault()
    if (!comment.trim()) return
    if (await send(COMMENT[target].path, { note: comment }, COMMENT[target].done)) setComment('')
  }
  const canReview = me.can.review && !['done', 'archived', 'blocked'].includes(status)
  const canRetry = me.can.review && status === 'blocked'
  const retry = () => void send('retry', {}, 'Tugas dikembalikan ke antrean. Agent akan mengerjakannya lagi.')
  const modes = Object.keys(REVIEW) as ReviewMode[]
  return <section className="task-section" aria-label="Tindakan">
    <p className="eyebrow">KEPUTUSAN ANDA</p>
    {status === 'blocked' && <p className="file-notice">{blocked === 'rejected'
      ? 'Ditolak oleh anggota tim (alasannya di komentar). "Coba lagi" mengembalikan tugas ke agent untuk dikerjakan ulang.'
      : 'Tertahan: agent gagal (lihat Kegagalan terakhir, mis. API key model ditolak) atau menunggu masukan. Perbaiki penyebabnya, lalu "Coba lagi".'}</p>}
    {canRetry && <div className="review-actions"><button type="button" className="primary-button" disabled={busy} onClick={retry}>↻ Coba lagi</button></div>}
    {canReview && <div className="review-actions">{modes.map((item) => <button type="button" key={item} className="secondary-button bad" aria-pressed={mode === item} disabled={busy} onClick={() => { setMode(mode === item ? undefined : item); setMessage(undefined) }}>{REVIEW[item].label}</button>)}</div>}
    {mode && <form className="review-form" onSubmit={submitReview}>
      <label className="field-label" htmlFor="review-note">{REVIEW[mode].field}</label>
      <textarea id="review-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={4000} required={REVIEW[mode].required} autoFocus/>
      <div className="review-actions"><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Mengirim…' : REVIEW[mode].submit}</button><button type="button" className="secondary-button" onClick={() => setMode(undefined)}>Batal</button></div>
    </form>}
    {me.can.comment && <form className="review-form" onSubmit={submitComment}>
      <div className="quick-filters" role="group" aria-label="Komentar untuk">{(Object.keys(COMMENT) as CommentTarget[]).map((item) => <button type="button" key={item} className="chip chip-button" aria-pressed={target === item} onClick={() => { setTarget(item); setMessage(undefined) }}>{COMMENT[item].tab}</button>)}</div>
      <label className="field-label" htmlFor="task-comment">{COMMENT[target].field}</label>
      <textarea id="task-comment" value={comment} onChange={(event) => setComment(event.target.value)} maxLength={4000} placeholder={COMMENT[target].placeholder}/>
      <div><button type="submit" className="secondary-button" disabled={busy || !comment.trim()}>Kirim komentar</button></div>
    </form>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}
