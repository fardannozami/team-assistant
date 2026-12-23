import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { CONTROL_ICON, IconButton, Tooltip } from '../../components/ny-ui/index.ts'
import { columnCounter, columnDomId, columnEmpty, tabDomId, type BoardColumn as Column } from './board-model.ts'

/**
 * One flow column (NAYA_REDESIGN_RULES.md §4.3, revisi Fase 2): a single fixed-height header row (name +
 * counter, a plus icon button on Masuk for those who may instruct) so the first cards line up across columns, then the
 * cards and the empty states. Review stands out by its warm background and top accent only. On phones
 * it is the panel of its tab. Arsip (ArchiveColumn) uses it too, with its fold button as `action`, its own
 * empty texts, and `notice` while its cards load or cannot be read.
 */
export function BoardColumn({ column, filtered, canInstruct, onInstruct, onResetFilters, tab, className, action, notice, emptyText = 'Belum ada kartu.', noMatchText = 'Tidak ada kartu yang cocok dengan filter.', children }: {
  column: Column
  filtered: boolean
  canInstruct: boolean
  onInstruct: () => void
  onResetFilters: () => void
  /** Phone layout: this column is a tab panel, hidden unless selected. */
  tab?: { selected: boolean }
  className?: string
  /** One more control at the end of the header row. */
  action?: ReactNode
  /** Shown instead of the cards and the empty states (loading, cannot be read). */
  notice?: ReactNode
  emptyText?: string
  noMatchText?: string
  children: ReactNode
}) {
  const counter = columnCounter(column, filtered)
  const empty = columnEmpty(column)
  const titleId = `${columnDomId(column.id)}-title`
  return <section id={columnDomId(column.id)} className={className ? `ny-col ${className}` : 'ny-col'} data-stage={column.id}
    aria-labelledby={tab ? tabDomId(column.id) : titleId} role={tab ? 'tabpanel' : undefined} hidden={tab ? !tab.selected : undefined}>
    <div className="ny-col-head">
      {/* tabIndex -1: focus can land here (never by Tab), e.g. on Selesai once its last card was deleted. */}
      <h2 id={titleId} className="ny-col-title" tabIndex={-1}>{column.label}</h2>
      {/* Screen readers get the words ("2 dari 5 kartu ditampilkan"); aria-label on a plain span is not read reliably. */}
      <span className="ny-col-count" title={filtered ? counter.label : undefined}><span aria-hidden="true">{counter.text}</span><span className="ny-sr-only">{counter.label}</span></span>
      {column.index === 0 && canInstruct && <Tooltip content="Buat instruksi baru (N)">
        <IconButton label="Buat instruksi baru" className="ny-col-add" onClick={onInstruct}><Plus {...CONTROL_ICON}/></IconButton>
      </Tooltip>}
      {action}
    </div>
    <div className="ny-col-body">
      {notice ?? <>
        {empty === 'none' && <p className="ny-col-empty">{emptyText}</p>}
        {empty === 'filtered' && <div className="ny-col-empty"><p>{noMatchText}</p><button type="button" className="ny-link-button" onClick={onResetFilters}>Reset filter</button></div>}
        {!empty && <ul className="ny-col-list" role="list" aria-labelledby={titleId}>{children}</ul>}
      </>}
    </div>
  </section>
}
