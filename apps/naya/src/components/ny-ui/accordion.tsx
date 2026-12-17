import { ChevronRight } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { CONTROL_ICON } from './icon.ts'

/**
 * One collapsible section: a heading with a button (`aria-expanded`, `aria-controls`) and a panel. Closed
 * by default; the panel stays mounted while closed (hidden), so what is typed or chosen inside survives.
 * Built without a library (no new dependency): a disclosure is a button and a `hidden` region.
 */
export function Accordion({ title, meta, defaultOpen = false, open: openProp, onOpenChange, level = 3, className, children }: {
  title: ReactNode
  /** Shown at the end of the header row (a status Badge); part of the button, so it is read with the title. */
  meta?: ReactNode
  defaultOpen?: boolean
  /** Controlled mode (optional): the parent owns the state, e.g. to open the section after an action. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** The heading level of the section title, to fit the page outline. */
  level?: 2 | 3 | 4
  className?: string
  children: ReactNode
}) {
  const id = useId()
  const [own, setOwn] = useState(defaultOpen)
  const open = openProp ?? own
  const toggle = () => { setOwn(!open); onOpenChange?.(!open) }
  const Heading = `h${level}` as const
  return <section className={['ny-accordion', className].filter(Boolean).join(' ')} data-open={open || undefined}>
    <Heading className="ny-accordion-heading">
      <button type="button" className="ny-accordion-trigger" id={`${id}-trigger`} aria-expanded={open} aria-controls={`${id}-panel`} onClick={toggle}>
        <ChevronRight {...CONTROL_ICON} className="ny-accordion-chevron"/>
        <span>{title}</span>
        {meta && <span className="ny-accordion-meta">{meta}</span>}
      </button>
    </Heading>
    <div className="ny-accordion-panel" id={`${id}-panel`} role="region" aria-labelledby={`${id}-trigger`} hidden={!open}>{children}</div>
  </section>
}
