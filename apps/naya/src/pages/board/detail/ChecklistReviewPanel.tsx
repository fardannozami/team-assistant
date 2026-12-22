import { Check, ChevronRight, MessageSquareWarning, Undo2, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { imageIdsIn, withImageMarkers, withoutImageMarkers } from '@repo/shared/naya-images'
import { rosterAgent } from '@repo/shared/naya-roster'
import { useMe } from '../../../access.ts'
import { Badge, Button, CONTROL_ICON } from '../../../components/ny-ui/index.ts'
import { agentLabel, formatRelative } from '../../../format.ts'
import { MediaGallery } from '../../../image-attach.tsx'
import { useImageAttachments } from '../../../image-attachments.ts'
import { usePeople } from '../../../people.ts'
import type { Checklist, ChecklistItem, ChecklistStatus, Member } from '../../../types.ts'
import { AttachImages } from './AttachImages.tsx'
import { checklistProgress, closedChecklistHint, decisionMessage, emptyChecklistHint, ITEM_STATUS_LABEL, ITEM_STATUS_TONE, mayAssign, mayDecide, NOTE_FIELD } from './detail-model.ts'
import { useDraft } from './draft-context.ts'
import type { Mutate, Notice } from './detail-types.ts'
import { PicPicker } from './PicPicker.tsx'

/**
 * The human half of a card in review (§4.6, G-18). Every item is decided on its own: Selesai, Feedback
 * (what to fix, required) or Ditolak (why, required), with an inline note and a way to take the decision
 * back. There is no "approve all": the card only moves once nobody is still checking. A reviewer can
 * decide any item; an item's PIC (or anyone of a team card's team, for items without PIC) decides theirs.
 * An item made by its own sub-card (`sourceTaskId`) opens that card under the same panel.
 *
 * Every item waits on its own (`ItemAction`): only the button that was pressed turns, the other actions of that
 * item are locked so nothing is sent twice, and the other items stay as they are. A note being sent stays in its
 * box, read only, until the card shows the decision.
 */
export function ChecklistReviewPanel({ checklist, mutate, onOpenTask }: { checklist: Checklist; mutate: Mutate; onOpenTask?: (id: string) => void }) {
  const me = useMe()
  const people = usePeople()
  const [notice, setNotice] = useState<Notice>()
  if (!me) return null
  const { items, status } = checklist
  const open = status === 'review'
  const progress = checklistProgress(items)
  const assign = mayAssign(me.can)
  const myPool = people.find((person) => person.id === me.user.employeeId)?.pool
  const decide = async (item: ChecklistItem, next: ChecklistStatus, note?: string): Promise<boolean> => {
    setNotice(undefined)
    const result = await mutate<{ outcome?: string }>(`checklist/${encodeURIComponent(item.id)}`, { status: next, ...(note ? { note } : {}) })
    setNotice(result.ok ? { ok: true, text: decisionMessage(result.data.outcome, next) } : { ok: false, text: result.message })
    return result.ok
  }
  const reassign = async (item: ChecklistItem, pic: string | null): Promise<void> => {
    setNotice(undefined)
    const result = await mutate(`checklist/${encodeURIComponent(item.id)}/pic`, { pic })
    if (!result.ok) setNotice({ ok: false, text: result.message })
  }
  return <section className="ny-section ny-checklist" aria-labelledby="ny-checklist-title">
    <header className="ny-section-head">
      <h3 id="ny-checklist-title" className="ny-section-title">Checklist Tim</h3>
      {items.length > 0 && <Badge tone={progress.done === progress.total ? 'success' : 'neutral'} className="ny-num">{progress.label}</Badge>}
    </header>
    {checklist.continuesFrom && <p className="ny-hint">Lanjutan dari kartu <span className="ny-mono">#{checklist.continuesFrom}</span> yang sudah disetujui Sales/PM.</p>}
    {!items.length && <p className="ny-hint">{emptyChecklistHint(status)}</p>}
    {items.length > 0 && !open && <p className="ny-hint">{closedChecklistHint(status)}</p>}
    {items.length > 0 && <ul className="ny-checklist-items">{items.map((item) => <ChecklistItemRow key={item.id} item={item} open={open} people={people} canAssign={assign}
      canDecide={mayDecide(item, { employeeId: me.user.employeeId, canReview: me.can.review, group: checklist.group, myPool })}
      onAssign={(pic) => reassign(item, pic)} onDecide={(next, note) => decide(item, next, note)} onOpen={onOpenTask}/>)}</ul>}
    {open && items.length > 0 && <p className="ny-hint">Kartu baru maju setelah semua item diputuskan: semua Selesai menutup kartu; Feedback dan Ditolak dikirim ke agent beserta catatannya.</p>}
    {notice && <p className={notice.ok ? 'ny-form-success' : 'ny-form-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
  </section>
}

type NoteMode = 'feedback' | 'rejected'

/** What an item is busy with: a decision (Batalkan keputusan is `undo`) or a new PIC. */
export type ItemAction = 'done' | 'feedback' | 'rejected' | 'undo' | 'pic'
const actionOf = (status: ChecklistStatus): ItemAction => (status === 'in_progress' ? 'undo' : status)

function ChecklistItemRow({ item, open, people, canAssign, canDecide, onAssign, onDecide, onOpen }: {
  item: ChecklistItem
  open: boolean
  people: Member[]
  canAssign: boolean
  canDecide: boolean
  onAssign: (pic: string | null) => Promise<void>
  onDecide: (status: ChecklistStatus, note?: string) => Promise<boolean>
  onOpen?: (id: string) => void
}) {
  const ids = useId()
  const [mode, setMode] = useState<NoteMode>()
  const [note, setNote] = useState('')
  // The one request this item is waiting for, if any.
  const [running, setRunning] = useState<ItemAction>()
  const busy = running !== undefined
  const images = useImageAttachments()
  useDraft(`item-${item.id}`, Boolean(note.trim() || images.ids.length))
  const pic = people.find((person) => person.id === item.picEmployeeId)
  // The blueprint names who reviews each agent's work; shown as a hint next to the PIC.
  const reviewer = rosterAgent(item.agent)?.pic
  const run = async <T,>(action: ItemAction, work: () => Promise<T>): Promise<T> => {
    setRunning(action)
    try { return await work() } finally { setRunning(undefined) }
  }
  const decide = async (status: ChecklistStatus, text?: string) => {
    const ok = await run(actionOf(status), () => onDecide(status, text))
    if (ok) { setMode(undefined); setNote(''); images.clear() }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode && note.trim()) void decide(mode, withImageMarkers(note, images.ids))
  }
  const decided = item.status !== 'in_progress'
  return <li className="ny-item" data-status={item.status}>
    <div className="ny-item-head">
      <Badge tone={ITEM_STATUS_TONE[item.status]}>{ITEM_STATUS_LABEL[item.status]}</Badge>
      <b className="ny-item-title">{item.title}</b>
      <span className="ny-mono ny-num ny-item-version">v{item.version}</span>
      {item.sourceTaskId && onOpen && <Button variant="ghost" className="ny-item-open" aria-label={`Buka detail ${item.title}`} title={`#${item.sourceTaskId}`}
        icon={<ChevronRight {...CONTROL_ICON}/>} onClick={() => onOpen(item.sourceTaskId!)}>Buka detail</Button>}
    </div>
    <div className="ny-item-meta">
      {canAssign && open
        ? <PicPicker label="PIC item" value={item.picEmployeeId} people={people} onChange={(pic) => run('pic', () => onAssign(pic))} disabled={busy && running !== 'pic'}/>
        : <span className="ny-hint">PIC: {pic?.name ?? (item.picEmployeeId ?? 'belum ada')}</span>}
      {item.agent && <span className="ny-hint">dikerjakan {agentLabel(item.agent)}{reviewer && reviewer !== 'PIC kartu' ? ` · review oleh ${reviewer}` : ''}</span>}
      {item.handedAt && !decided && <span className="ny-hint">diserahkan {formatRelative(item.handedAt)}</span>}
    </div>
    {item.note && <>
      <p className="ny-item-note" data-previous={!decided || undefined}>{!decided ? `Catatan versi sebelumnya: ${withoutImageMarkers(item.note)}` : withoutImageMarkers(item.note)}</p>
      <MediaGallery ids={imageIdsIn(item.note)}/>
    </>}
    {open && canDecide && <div className="ny-item-actions" role="group" aria-label={`Keputusan untuk ${item.title}`}>
      {!decided
        ? <>
          <Button variant="primary" loading={running === 'done'} loadingLabel="Menyimpan…" disabled={busy} icon={<Check {...CONTROL_ICON}/>} onClick={() => void decide('done')}>Selesai</Button>
          <Button variant="warning" pressed={mode === 'feedback'} disabled={busy} icon={<MessageSquareWarning {...CONTROL_ICON}/>} onClick={() => setMode(mode === 'feedback' ? undefined : 'feedback')}>Feedback</Button>
          <Button variant="danger" pressed={mode === 'rejected'} disabled={busy} icon={<X {...CONTROL_ICON}/>} onClick={() => setMode(mode === 'rejected' ? undefined : 'rejected')}>Ditolak</Button>
        </>
        : <Button loading={running === 'undo'} loadingLabel="Membatalkan…" disabled={busy} icon={<Undo2 {...CONTROL_ICON}/>} onClick={() => void decide('in_progress')}>Batalkan keputusan</Button>}
    </div>}
    {mode && !decided && <form className="ny-form ny-item-note-form" onSubmit={submit} noValidate>
      <div className="ny-field">
        <label className="ny-label" htmlFor={`${ids}-note`}>{NOTE_FIELD[mode]}</label>
        <textarea id={`${ids}-note`} className="ny-textarea" value={note} onChange={(event) => setNote(event.target.value)} onPaste={images.onPaste} maxLength={3600} rows={3} required autoFocus
          readOnly={busy} data-locked={busy || undefined}/>
      </div>
      <AttachImages attachments={images} disabled={busy}/>
      <div className="ny-form-actions ny-form-actions--start">
        <Button type="submit" variant="primary" loading={running === mode} loadingLabel="Menyimpan…" disabled={busy || images.busy || !note.trim()}>Simpan</Button>
        <Button disabled={busy} onClick={() => setMode(undefined)}>Batal</Button>
      </div>
    </form>}
  </li>
}
