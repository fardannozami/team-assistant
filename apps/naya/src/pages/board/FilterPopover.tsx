import { ListFilter } from 'lucide-react'
import { Button, CONTROL_ICON, Popover, PopoverClose, PopoverContent, PopoverTrigger, Tooltip } from '../../components/ny-ui/index.ts'
import { PRESENCE_LABEL } from '../../format.ts'
import type { Member } from '../../types.ts'

/** One group of checkboxes in the popover (PIC, Prioritas, Status…). */
export interface FilterSection {
  id: string
  legend: string
  options: { value: string; label: string; presence?: Member['presence'] }[]
  selected: string[]
  onToggle: (value: string) => void
  /** Said instead of the list when there is nothing to choose. */
  empty?: string
  /** A quiet line under the list. */
  hint?: string
}

/**
 * "Filter" (shortcut F): checkbox groups in a non-modal Radix popover (§4.3). Papan Tugas passes PIC +
 * Status, Tugas Saya Prioritas + Status. Escape or a click outside closes it and focus goes back to the
 * button; the panel stays on screen (flips and shifts). Changes apply at once.
 */
export function FilterPopover({ open, onOpenChange, count, sections, label = 'Filter papan', onReset }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Active values, shown on the button. */
  count: number
  sections: FilterSection[]
  /** The panel's accessible name. */
  label?: string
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
    <PopoverContent className="ny-filter-panel" aria-label={label}>
      {sections.map((section) => <fieldset key={section.id} className="ny-fieldset">
        <legend className="ny-legend">{section.legend}</legend>
        {section.options.length === 0 && section.empty ? <p className="ny-hint">{section.empty}</p> : section.options.map((option) => <label key={option.value} className="ny-check">
          <input type="checkbox" checked={section.selected.includes(option.value)} onChange={() => section.onToggle(option.value)}/>
          <span className="ny-check-text">{option.label}</span>
          {option.presence && <span className="ny-presence" data-presence={option.presence}><span className="ny-presence-dot" aria-hidden="true"/>{PRESENCE_LABEL[option.presence]}</span>}
        </label>)}
        {section.hint && <p className="ny-hint">{section.hint}</p>}
      </fieldset>)}
      <div className="ny-popover-actions">
        <button type="button" className="ny-link-button" onClick={onReset} disabled={count === 0}>Reset filter</button>
        <PopoverClose asChild><Button>Tutup</Button></PopoverClose>
      </div>
    </PopoverContent>
  </Popover>
}
