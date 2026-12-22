import { Archive, ChevronsRight, ChevronUp, RefreshCw } from 'lucide-react'
import type { KeyboardEvent, ReactNode, Ref } from 'react'
import { Button, CARD_ICON, CONTROL_ICON, IconButton, Tooltip } from '../../components/ny-ui/index.ts'
import { SkeletonCard } from '../../design/ny-ui.tsx'
import type { Task } from '../../types.ts'
import {
  ARCHIVE_COLUMN, ARCHIVE_EMPTY, ARCHIVE_LOADING, ARCHIVE_NO_MATCH, archivedAriaLabel, archivedFromText, archivedWhen, archiveTitle, type ArchivedTask,
} from './archive-model.ts'
import { BoardColumn } from './BoardColumn.tsx'
import { columnDomId, priorityLine, taskKey, type BoardColumn as Column } from './board-model.ts'

/**
 * Arsip, the fifth column right of Selesai. Folded by default (the person's choice is remembered on this device):
 * a narrow strip "Arsip (N)" beside the four flow columns from 768px, a full-width bar under the column on a
 * phone. Opened, it is a column like the others (BoardColumn) whose cards load only now (lazy), most recently
 * archived first; its header folds it again. Archived cards are read only: they open the same detail drawer,
 * where Pulihkan and Hapus are.
 */
export function ArchiveColumn({ open, count, column, filtered, phone, loading, failed, onOpenChange, onRetry, onResetFilters, toggleRef, children }: {
  open: boolean
  /** The archived cards on the boards in view; undefined while unknown. */
  count: number | undefined
  column: Column
  filtered: boolean
  phone: boolean
  /** The list is on its way (first read since opening). */
  loading: boolean
  /** Why the list could not be read. */
  failed?: string
  onOpenChange: (open: boolean) => void
  onRetry: () => void
  onResetFilters: () => void
  /** The control that opens or folds the column (focus comes back to it). */
  toggleRef?: Ref<HTMLButtonElement>
  children: ReactNode
}) {
  const title = archiveTitle(count)
  if (!open) {
    return <section id={columnDomId(ARCHIVE_COLUMN.id)} className="ny-col ny-col-archive" data-stage={ARCHIVE_COLUMN.id} data-folded aria-label={`Kolom ${ARCHIVE_COLUMN.label}`}>
      <Tooltip content="Tampilkan kartu yang diarsipkan" side={phone ? 'top' : 'left'}>
        <button ref={toggleRef} type="button" className="ny-archive-toggle" aria-expanded="false" aria-controls={columnDomId(ARCHIVE_COLUMN.id)} onClick={() => onOpenChange(true)}>
          <Archive {...CONTROL_ICON}/>
          <span className="ny-archive-toggle-label">{title}</span>
        </button>
      </Tooltip>
    </section>
  }
  const fold = <Tooltip content="Lipat kolom Arsip">
    <IconButton ref={toggleRef} label={`Lipat kolom ${ARCHIVE_COLUMN.label}`} className="ny-archive-fold" aria-expanded="true" aria-controls={columnDomId(ARCHIVE_COLUMN.id)} onClick={() => onOpenChange(false)}>
      {phone ? <ChevronUp {...CONTROL_ICON}/> : <ChevronsRight {...CONTROL_ICON}/>}
    </IconButton>
  </Tooltip>
  const notice = loading
    ? <div className="ny-col-list" aria-busy="true"><p className="ny-sr-only" role="status">{ARCHIVE_LOADING}</p>{[0, 1].map((item) => <SkeletonCard key={item}/>)}</div>
    : failed && !column.tasks.length
      ? <div className="ny-col-empty" role="alert"><p>{failed}</p><Button onClick={onRetry} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button></div>
      : undefined
  return <BoardColumn column={column} filtered={filtered} canInstruct={false} onInstruct={() => {}} onResetFilters={onResetFilters}
    className="ny-col-archive" action={fold} notice={notice} emptyText={ARCHIVE_EMPTY} noMatchText={ARCHIVE_NO_MATCH}>
    {children}
  </BoardColumn>
}

/**
 * An archived card: the priority line, the title, and when it was archived (by whom in the tooltip) with the
 * status Pulihkan gives back. Muted like Selesai; one button, everything said in its aria-label.
 */
export function ArchivedCard({ task, board, tabIndex, cardRef, onOpen, onKeyDown, onFocus }: {
  task: ArchivedTask
  /** The card's board, named when there is more than one. */
  board: string | null
  tabIndex: 0 | -1
  cardRef: (element: HTMLElement | null) => void
  onOpen: (task: Task, trigger: HTMLButtonElement) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onFocus: () => void
}) {
  const priority = priorityLine(task.priority)
  const when = archivedWhen(task)
  const from = archivedFromText(task.archivedFrom)
  return <button type="button" ref={cardRef} className="ny-card ny-card-archived" data-task-key={taskKey(task)} tabIndex={tabIndex}
    aria-label={archivedAriaLabel(task, board)} onClick={(event) => onOpen(task, event.currentTarget)} onKeyDown={onKeyDown} onFocus={onFocus}>
    <span className="ny-card-main">
      <span className="ny-card-prio" role="img" data-level={priority.level} title={priority.label} aria-label={priority.label}/>
      <span className="ny-card-title" title={task.title}>{task.title}</span>
    </span>
    <span className="ny-card-foot" aria-hidden="true">
      <span className="ny-card-badges"><span className="ny-card-when" title={when.title}><Archive {...CARD_ICON}/><span className="ny-card-when-text">{when.text}</span></span></span>
      {from && <span className="ny-card-from">{from}</span>}
    </span>
  </button>
}
