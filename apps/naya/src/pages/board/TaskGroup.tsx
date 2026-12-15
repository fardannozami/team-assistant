import { Activity, ChevronRight, CircleCheck, ClipboardCheck, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { CONTROL_ICON } from '../../components/ny-ui/index.ts'
import { groupCounter, type MyGroup } from './my-tasks-model.ts'

const GROUP_ICON: Record<string, ReactNode> = {
  blocked: <TriangleAlert {...CONTROL_ICON}/>,
  review: <ClipboardCheck {...CONTROL_ICON}/>,
  active: <Activity {...CONTROL_ICON}/>,
  done: <CircleCheck {...CONTROL_ICON}/>,
}

const groupDomId = (id: string) => `ny-group-${id}`

/**
 * One urgency group of the Tugas Saya list: a compact header (lucide icon, name, count badge `{shown}` or
 * `{shown} / {total}` while filtered) and its rows. Tertahan carries a soft red accent, Perlu Review the amber
 * of the Review column on Papan Tugas. A `collapsible` group (Selesai) has its header as a disclosure button
 * (`aria-expanded`, `aria-controls`) and renders no rows while folded.
 */
export function TaskGroup({ group, filtered, collapsible = false, open = true, onToggle, children }: {
  group: MyGroup
  filtered: boolean
  collapsible?: boolean
  open?: boolean
  onToggle?: () => void
  children: ReactNode
}) {
  const counter = groupCounter(group, filtered)
  const id = groupDomId(group.id)
  const inner = <>
    {collapsible && <ChevronRight {...CONTROL_ICON} className="ny-group-chevron"/>}
    <span className="ny-group-icon">{GROUP_ICON[group.id]}</span>
    <span className="ny-group-title">{group.label}</span>
    {/* Screen readers get the words ("2 dari 5 tugas ditampilkan"); aria-label on a plain span is not read reliably. */}
    <span className="ny-group-count" title={filtered ? counter.label : undefined}><span aria-hidden="true">{counter.text}</span><span className="ny-sr-only">, {counter.label}</span></span>
  </>
  return <section id={id} className="ny-group" data-group={group.id} aria-labelledby={`${id}-title`}>
    <h2 className="ny-group-head">
      {collapsible
        ? <button type="button" id={`${id}-title`} className="ny-group-toggle" aria-expanded={open} aria-controls={`${id}-list`} onClick={onToggle}>{inner}</button>
        : <span id={`${id}-title`} className="ny-group-heading">{inner}</span>}
    </h2>
    <ul id={`${id}-list`} className="ny-task-list" role="list" hidden={!open}>{open && children}</ul>
  </section>
}
