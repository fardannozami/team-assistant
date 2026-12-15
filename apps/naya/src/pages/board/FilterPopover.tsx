import { ListFilter } from 'lucide-react'
import { Button, CONTROL_ICON, Popover, PopoverClose, PopoverContent, PopoverTrigger, Tooltip } from '../../components/ny-ui/index.ts'
import { PRESENCE_LABEL } from '../../format.ts'
import type { PicOption, StatusOption } from './board-model.ts'

/**
 * "Filter" (shortcut F): PIC and status checkboxes in a non-modal Radix popover (§4.3). Escape or a
 * click outside closes it and focus goes back to the button; the panel stays on screen (flips and
 * shifts). Changes apply at once.
 */
export function FilterPopover({ open, onOpenChange, count, pics, statuses, selectedPics, selectedStatuses, onTogglePic, onToggleStatus, onReset }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Active PIC + status values, shown on the button. */
  count: number
  pics: PicOption[]
  statuses: StatusOption[]
  selectedPics: string[]
  selectedStatuses: string[]
  onTogglePic: (value: string) => void
  onToggleStatus: (value: string) => void
  onReset: () => void
}) {
  return <Popover open={open} onOpenChange={onOpenChange}>
    <Tooltip content="Filter (F)">
      <PopoverTrigger asChild>
        <Button className="ny-filter-button" icon={<ListFilter {...CONTROL_ICON}/>} data-active={count > 0 || undefined}>
          Filter{count > 0 && <><span className="ny-btn-count" aria-hidden="true">{count}</span><span className="ny-sr-only">, {count} aktif</span></>}
        </Button>
      </PopoverTrigger>
    </Tooltip>
    <PopoverContent className="ny-filter-panel" aria-label="Filter papan">
      <fieldset className="ny-fieldset">
        <legend className="ny-legend">PIC</legend>
        {pics.length === 0 ? <p className="ny-hint">Belum ada PIC di papan ini.</p> : pics.map((option) => <label key={option.value} className="ny-check">
          <input type="checkbox" checked={selectedPics.includes(option.value)} onChange={() => onTogglePic(option.value)}/>
          <span className="ny-check-text">{option.label}</span>
          {option.presence && <span className="ny-presence" data-presence={option.presence}><span className="ny-presence-dot" aria-hidden="true"/>{PRESENCE_LABEL[option.presence]}</span>}
        </label>)}
      </fieldset>
      <fieldset className="ny-fieldset">
        <legend className="ny-legend">Status</legend>
        {statuses.map((option) => <label key={option.value} className="ny-check">
          <input type="checkbox" checked={selectedStatuses.includes(option.value)} onChange={() => onToggleStatus(option.value)}/>
          <span className="ny-check-text">{option.label}</span>
        </label>)}
        <p className="ny-hint">Tanpa centang: semua status kecuali Diarsipkan.</p>
      </fieldset>
      <div className="ny-popover-actions">
        <button type="button" className="ny-link-button" onClick={onReset} disabled={count === 0}>Reset filter</button>
        <PopoverClose asChild><Button>Tutup</Button></PopoverClose>
      </div>
    </PopoverContent>
  </Popover>
}
