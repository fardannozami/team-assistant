import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, ConfirmDialog, CONTROL_ICON, Tooltip } from '../../../components/ny-ui/index.ts'
import type { Task } from '../../../types.ts'
import {
  ARCHIVE_LABEL, ARCHIVE_REVIEW_DESCRIPTION, ARCHIVE_REVIEW_TITLE, archiveDoneText, DELETE_CONFIRM, DELETE_DESCRIPTION, DELETE_LABEL, deleteCard, deleteTitle,
  RESTORE_LABEL, restoreDoneText, type ArchiveCan,
} from '../archive-model.ts'
import type { Mutate, Notice } from './detail-types.ts'

/**
 * Arsipkan, Pulihkan and Hapus in the drawer's header (never per checklist item). A card on the board (Selesai
 * included) gets "Arsipkan" from Owner, Admin and PM; one in review asks first, since its checklist stops waiting.
 * An archived card is read only, with "Pulihkan" (same roles) and the red "Hapus" (Owner, Admin), which asks in a
 * ConfirmDialog naming the card and closes the drawer once it is gone. Every button waits while a request runs;
 * a refusal (409: an agent still working, a card still waiting on this one) or a network error is said in the
 * drawer, and the card stays where it was.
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
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<'archive' | 'delete'>()
  const [error, setError] = useState<string>()
  const archived = status === 'archived'
  if (!task.id || (archived ? !can.archive && !can.delete : !can.archive)) return null

  const ask = (what: 'archive' | 'delete') => { setError(undefined); setAsking(what) }
  const write = async (path: 'archive' | 'unarchive') => {
    setBusy(true)
    setError(undefined)
    const result = await mutate<{ archivedIds?: string[]; restoredIds?: string[] }>(path)
    setBusy(false)
    if (result.ok) {
      setAsking(undefined)
      onNotice({ ok: true, text: path === 'archive' ? archiveDoneText(result.data.archivedIds?.length ?? 1) : restoreDoneText(result.data.restoredIds?.length ?? 1) })
    } else if (asking) setError(result.message)
    else onNotice({ ok: false, text: result.message })
  }
  const remove = async () => {
    setBusy(true)
    setError(undefined)
    const result = await deleteCard(task.id!, task.board)
    setBusy(false)
    if (result.ok) { setAsking(undefined); onDeleted() } else setError(result.message)
  }

  return <>
    {!archived && <Tooltip content="Arsipkan kartu (bisa dipulihkan)">
      <Button className="ny-archive-card" aria-label="Arsipkan kartu" icon={<Archive {...CONTROL_ICON}/>} disabled={busy} aria-busy={busy || undefined}
        onClick={() => (status === 'review' ? ask('archive') : void write('archive'))}><span className="ny-archive-label">{ARCHIVE_LABEL}</span></Button>
    </Tooltip>}
    {archived && can.archive && <Button variant="primary" className="ny-restore-card" aria-label="Pulihkan kartu" icon={<ArchiveRestore {...CONTROL_ICON}/>} disabled={busy} aria-busy={busy || undefined}
      onClick={() => void write('unarchive')}>{RESTORE_LABEL}</Button>}
    {archived && can.delete && <Tooltip content="Hapus permanen">
      <Button variant="danger" className="ny-delete-card" aria-label="Hapus kartu permanen" icon={<Trash2 {...CONTROL_ICON}/>} disabled={busy} onClick={() => ask('delete')}>
        <span className="ny-archive-label">{DELETE_LABEL}</span>
      </Button>
    </Tooltip>}
    {asking === 'archive' && <ConfirmDialog title={ARCHIVE_REVIEW_TITLE} description={ARCHIVE_REVIEW_DESCRIPTION} confirmLabel={ARCHIVE_LABEL} busy={busy} error={error}
      onConfirm={() => void write('archive')} onCancel={() => setAsking(undefined)}/>}
    {asking === 'delete' && <ConfirmDialog title={deleteTitle(title)} description={DELETE_DESCRIPTION} tone="danger" confirmLabel={DELETE_CONFIRM} busy={busy} error={error}
      onConfirm={() => void remove()} onCancel={() => setAsking(undefined)}/>}
  </>
}
