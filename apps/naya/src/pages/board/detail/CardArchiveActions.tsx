import { Archive, ArchiveRestore, Bot, ListChecks, MessagesSquare, NotebookPen, Paperclip, Trash2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, CARD_ICON, CONFIRM_ICON, ConfirmDialog, CONTROL_ICON, Tooltip } from '../../../components/ny-ui/index.ts'
import type { Task } from '../../../types.ts'
import { statusLabel } from '../../taskboard/task-labels.ts'
import {
  ARCHIVE_LABEL, ARCHIVE_REVIEW_DESCRIPTION, ARCHIVE_REVIEW_TITLE, archiveDoneText, DELETE_CONFIRM, DELETE_GONE, DELETE_GONE_LABEL, DELETE_LABEL, DELETE_TITLE, deleteCard,
  deleteDescription, mayDelete, RESTORE_LABEL, restoreDoneText, type ArchiveCan,
} from '../archive-model.ts'
import type { Mutate, Notice } from './detail-types.ts'

/**
 * Arsipkan, Pulihkan and Hapus in the drawer's header (never per checklist item, never on the card itself). A card
 * on the board (Selesai included) gets "Arsipkan" from Owner, Admin and PM; one in review asks first, since its
 * checklist stops waiting. A done card also gets the red outlined "Hapus" from Owner and Admin, straight from
 * Selesai without passing through Arsip. An archived card is read only, with "Pulihkan" (same roles) and "Hapus"
 * (Owner, Admin). Hapus asks in a red ConfirmDialog (for a done card: it skips Arsip and cannot be restored) that
 * shows the card (status + title) and what goes with it, and closes the drawer once it is gone. Every button waits while a request runs, and only the one that
 * started it turns (Button `loading`, same width; in a ConfirmDialog its confirm button); a refusal (409: an agent
 * still working, a card still waiting on this one, which the server names) or a network error is said in full in
 * the drawer or the dialog, and the card stays where it was.
 */
export function CardArchiveActions({ task, status, title, can, mutate, onNotice, onDeleted }: {
  task: Pick<Task, 'id' | 'board'>
  status: string
  title: string
  can: ArchiveCan
  mutate: Mutate
  onNotice: (notice: Notice) => void
  onDeleted: () => void
}) {
  // The request running, if any: only its own button turns, the others wait.
  const [running, setRunning] = useState<'archive' | 'unarchive' | 'delete'>()
  const busy = running !== undefined
  const [asking, setAsking] = useState<'archive' | 'delete'>()
  const [error, setError] = useState<string>()
  const archived = status === 'archived'
  const deletable = mayDelete(status, can)
  if (!task.id || (!can.archive && !deletable)) return null

  const ask = (what: 'archive' | 'delete') => { setError(undefined); setAsking(what) }
  const write = async (path: 'archive' | 'unarchive') => {
    setRunning(path)
    setError(undefined)
    const result = await mutate<{ archivedIds?: string[]; restoredIds?: string[] }>(path)
    setRunning(undefined)
    if (result.ok) {
      setAsking(undefined)
      onNotice({ ok: true, text: path === 'archive' ? archiveDoneText(result.data.archivedIds?.length ?? 1) : restoreDoneText(result.data.restoredIds?.length ?? 1) })
    } else if (asking) setError(result.message)
    else onNotice({ ok: false, text: result.message })
  }
  const remove = async () => {
    setRunning('delete')
    setError(undefined)
    const result = await deleteCard(task.id!, task.board)
    setRunning(undefined)
    if (result.ok) { setAsking(undefined); onDeleted() } else setError(result.message)
  }

  return <>
    {!archived && can.archive && <Tooltip content="Arsipkan kartu (bisa dipulihkan)">
      <Button className="ny-archive-card" aria-label="Arsipkan kartu" icon={<Archive {...CONTROL_ICON}/>} disabled={busy} loading={running === 'archive' && !asking}
        onClick={() => (status === 'review' ? ask('archive') : void write('archive'))}><span className="ny-archive-label">{ARCHIVE_LABEL}</span></Button>
    </Tooltip>}
    {archived && can.archive && <Button variant="primary" className="ny-restore-card" aria-label="Pulihkan kartu" icon={<ArchiveRestore {...CONTROL_ICON}/>} disabled={busy} loading={running === 'unarchive'}
      onClick={() => void write('unarchive')}>{RESTORE_LABEL}</Button>}
    {deletable && <Tooltip content={archived ? 'Hapus permanen' : 'Hapus permanen (tanpa lewat Arsip)'}>
      <Button variant="danger" className="ny-delete-card" aria-label="Hapus kartu permanen" icon={<Trash2 {...CONTROL_ICON}/>} disabled={busy} loading={running === 'delete' && !asking}
        onClick={() => ask('delete')}><span className="ny-archive-label">{DELETE_LABEL}</span></Button>
    </Tooltip>}
    {asking === 'archive' && <ConfirmDialog title={ARCHIVE_REVIEW_TITLE} description={ARCHIVE_REVIEW_DESCRIPTION} icon={<Archive {...CONFIRM_ICON}/>}
      confirmLabel={ARCHIVE_LABEL} confirmIcon={<Archive {...CONTROL_ICON}/>} busy={running === 'archive'} error={error}
      onConfirm={() => void write('archive')} onCancel={() => setAsking(undefined)}/>}
    {asking === 'delete' && <ConfirmDialog title={DELETE_TITLE} description={deleteDescription(status)} tone="danger" icon={<Trash2 {...CONFIRM_ICON}/>}
      confirmLabel={DELETE_CONFIRM} confirmIcon={<Trash2 {...CONTROL_ICON}/>} busy={running === 'delete'} error={error}
      onConfirm={() => void remove()} onCancel={() => setAsking(undefined)}>
      <DeletePreview status={status} title={title}/>
    </ConfirmDialog>}
  </>
}

const GONE_ICON: Record<(typeof DELETE_GONE)[number], LucideIcon> = {
  'Hasil kerja agent': Bot, Catatan: NotebookPen, Checklist: ListChecks, 'Komentar tim': MessagesSquare, Lampiran: Paperclip,
}

/** Inside the red confirmation: the card that goes (status badge + title, up to 3 lines) and what goes with it. */
function DeletePreview({ status, title }: { status: string; title: string }) {
  return <div className="ny-confirm-card">
    <div className="ny-confirm-card-head">
      <Badge tone={status === 'done' ? 'success' : 'neutral'}>{statusLabel(status)}</Badge>
      <p className="ny-confirm-card-title" title={title}>{title}</p>
    </div>
    <div className="ny-confirm-gone">
      <p className="ny-confirm-gone-label">{DELETE_GONE_LABEL}</p>
      <ul className="ny-confirm-gone-list">
        {DELETE_GONE.map((item) => { const Icon = GONE_ICON[item]; return <li key={item}><Icon {...CARD_ICON}/>{item}</li> })}
      </ul>
    </div>
  </div>
}
