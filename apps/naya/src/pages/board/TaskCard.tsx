import { CircleCheck, ListChecks, Lock, TriangleAlert } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import type { AgentName } from '../../agent-name.ts'
import { Avatar, Badge, CARD_ICON } from '../../components/ny-ui/index.ts'
import type { CardSummary, Task } from '../../types.ts'
import { cardAriaLabel, checklistBadge, picAvatar, priorityLine, taskKey } from './board-model.ts'

/**
 * One card on the board, Trello-clean (NAYA_REDESIGN_RULES.md §4.4): the priority line (always there,
 * four levels, so every title starts at the same height), the title, and one micro footer (Tertahan, checklist, lock, the working agent on the
 * left; the PIC avatar on the right) that only renders when it has something to show. Icons are
 * lucide at 14px; the card keeps a stable minimum height so a bare card is not squashed next to a full
 * one. Ids, boards, sub-statuses, handoff plans and long agent names live in the detail, not here.
 * The whole card is one button; everything in it is aria-hidden and said in its aria-label.
 */
export function TaskCard({ task, card, agentName, tabIndex, cardRef, onOpen, onKeyDown, onFocus }: {
  task: Task
  card: CardSummary | undefined
  agentName: AgentName
  tabIndex: 0 | -1
  cardRef: (element: HTMLElement | null) => void
  onOpen: (task: Task, trigger: HTMLButtonElement) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onFocus: () => void
}) {
  const priority = priorityLine(task.priority)
  const blocked = task.status === 'blocked'
  const checklist = card ? checklistBadge(card.done, card.total) : null
  // The working agent only matters while the AI works on it (Dikerjakan AI, not blocked).
  const agent = task.status === 'running' && task.assignee ? agentName(task.assignee) : null
  const pic = picAvatar(card)
  const left = blocked || checklist || task.private || agent
  return <button type="button" ref={cardRef} className="ny-card" data-blocked={blocked || undefined} data-task-key={taskKey(task)} tabIndex={tabIndex}
    aria-label={cardAriaLabel(task, card, agent)}
    onClick={(event) => onOpen(task, event.currentTarget)} onKeyDown={onKeyDown} onFocus={onFocus}>
    <span className="ny-card-main">
      <span className="ny-card-prio" role="img" data-level={priority.level} title={priority.label} aria-label={priority.label}/>
      <span className="ny-card-title" title={task.title}>{task.title}</span>
    </span>
    {(left || pic) && <span className="ny-card-foot" aria-hidden="true">
      <span className="ny-card-badges">
        {blocked && <Badge tone="danger" className="ny-card-blocked" icon={<TriangleAlert {...CARD_ICON}/>}>Tertahan</Badge>}
        {checklist && <Badge tone={checklist.full ? 'success' : 'neutral'} subtle={!checklist.full} className="ny-card-check" data-full={checklist.full || undefined} title={checklist.label}
          icon={checklist.full ? <CircleCheck {...CARD_ICON}/> : <ListChecks {...CARD_ICON}/>}>{checklist.text}</Badge>}
        {task.private && <span className="ny-card-lock" title="Kartu privat"><Lock {...CARD_ICON}/></span>}
        {agent && <span className="ny-card-agent" title={`Agent: ${agent}`}><span className="ny-card-agent-dot"/><span className="ny-card-agent-name">{agent}</span></span>}
      </span>
      {pic && <Avatar initials={pic.initials} tone={pic.tone} size="xs" shape={pic.kind === 'team' ? 'square' : 'circle'} className="ny-card-avatar" data-kind={pic.kind} title={`PIC: ${pic.name}`}/>}
    </span>}
  </button>
}
