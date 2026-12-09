import { useState, type FormEvent } from 'react'
import { imageIdsIn, withImageMarkers, withoutImageMarkers } from '@repo/shared/naya-images'
import { rosterAgent } from '@repo/shared/naya-roster'
import { PicSelect } from './checklist-pic-select.tsx'
import { agentLabel, formatRelative } from './format.ts'
import { ImageAttachField, MediaGallery } from './image-attach.tsx'
import { useImageAttachments } from './image-attachments.ts'
import type { ChecklistItem, ChecklistStatus, Member } from './types.ts'

const CHECKLIST_LABEL: Record<ChecklistStatus, string> = { in_progress: 'In Progress', done: 'Selesai', feedback: 'Feedback', rejected: 'Ditolak' }
const CHECKLIST_PILL: Record<ChecklistStatus, string> = { in_progress: 'review', done: 'done', feedback: 'ai', rejected: 'blocked' }

type Mode = 'feedback' | 'rejected'

export function ChecklistRow({ item, mayDecide, mayAssign, open, people: list, onAssign, onDecide }: {
  item: ChecklistItem
  mayDecide: boolean
  mayAssign: boolean
  open: boolean
  people: Member[]
  onAssign: (pic: string | null) => void
  onDecide: (status: ChecklistStatus, note?: string) => Promise<boolean>
}) {
  const [mode, setMode] = useState<Mode>()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const attachments = useImageAttachments()
  const pic = list.find((person) => person.id === item.picEmployeeId)
  // The blueprint names who reviews each agent's work; shown as a hint next to the PIC.
  const reviewer = rosterAgent(item.agent)?.pic
  const decide = async (status: ChecklistStatus, text?: string) => {
    setBusy(true)
    const ok = await onDecide(status, text)
    setBusy(false)
    if (ok) { setMode(undefined); setNote(''); attachments.clear() }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode && note.trim()) void decide(mode, withImageMarkers(note, attachments.ids))
  }
  return <li className="checklist-item">
    <div className="checklist-head">
      <span className={`pill pill-${CHECKLIST_PILL[item.status]}`}>{CHECKLIST_LABEL[item.status]}</span>
      <b>{item.title}</b>
      <span className="mono">v{item.version}</span>
    </div>
    <div className="checklist-meta">
      {mayAssign && open ? <PicSelect label="PIC" value={item.picEmployeeId} people={list} onChange={onAssign} disabled={busy}/> : <small>PIC: {pic?.name ?? 'belum ada'}</small>}
      {item.agent && <small>dikerjakan {agentLabel(item.agent)}{reviewer && reviewer !== 'PIC kartu' ? ` · review oleh ${reviewer}` : ''}</small>}
      {item.handedAt && item.status === 'in_progress' && <small>diserahkan {formatRelative(item.handedAt)}</small>}
    </div>
    {item.note && <>
      <p className={`small-note${item.status === 'in_progress' ? '' : ' checklist-note'}`}>{item.status === 'in_progress' ? `Catatan versi sebelumnya: ${withoutImageMarkers(item.note)}` : withoutImageMarkers(item.note)}</p>
      <MediaGallery ids={imageIdsIn(item.note)}/>
    </>}
    {open && mayDecide && <div className="review-actions">
      {item.status === 'in_progress'
        ? <>
          <button type="button" className="primary-button" disabled={busy} onClick={() => void decide('done')}>✓ Selesai</button>
          <button type="button" className="secondary-button warn" aria-pressed={mode === 'feedback'} disabled={busy} onClick={() => setMode(mode === 'feedback' ? undefined : 'feedback')}>↻ Feedback</button>
          <button type="button" className="secondary-button bad" aria-pressed={mode === 'rejected'} disabled={busy} onClick={() => setMode(mode === 'rejected' ? undefined : 'rejected')}>✕ Tolak</button>
        </>
        : <button type="button" className="secondary-button" disabled={busy} onClick={() => void decide('in_progress')}>Batalkan keputusan</button>}
    </div>}
    {mode && <form className="review-form" onSubmit={submit}>
      <label className="field-label" htmlFor={`note-${item.id}`}>{mode === 'feedback' ? 'Apa yang perlu diperbaiki? (wajib)' : 'Alasan penolakan (wajib)'}</label>
      <textarea id={`note-${item.id}`} value={note} onChange={(event) => setNote(event.target.value)} onPaste={attachments.onPaste} maxLength={3600} required autoFocus/>
      <ImageAttachField attachments={attachments} disabled={busy}/>
      <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || attachments.busy || !note.trim()}>{busy ? 'Menyimpan…' : 'Simpan'}</button><button type="button" className="secondary-button" onClick={() => setMode(undefined)}>Batal</button></div>
    </form>}
  </li>
}
