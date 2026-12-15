import { ChevronRight, CircleCheck, Lock, SquareCheck, TriangleAlert } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import type { AgentName } from '../../agent-name.ts'
import { Avatar, Badge, CARD_ICON, CONTROL_ICON, Skeleton, Tooltip } from '../../components/ny-ui/index.ts'
import type { CardSummary, Task } from '../../types.ts'
import { cardAriaLabel, checklistBadge, picAvatar, priorityLine, taskKey } from './board-model.ts'

/**
 * One task in the Tugas Saya list (NAYA_REDESIGN_RULES.md §5.1, Fase 4): a clean white row, no pill soup.
 * Left: the vertical priority bar (4 by 24px, the four --ny-prio-* levels of Papan Tugas, Radix tooltip).
 * Middle: the title (one line on desktop, two on a phone) and, only when there is something to say, a micro
 * line: the board (when "Semua board" is chosen and it is not "default"), "Privat", the working agent.
 * Right: "Tertahan", the checklist badge (green once every item is done), the PIC avatar, a chevron.
 * The whole row is one button: click, Enter or Space opens the TaskDetailDrawer; everything inside is
 * said in its aria-label. Below 768px the badges wrap under the title (CSS), never sideways.
 */
export function TaskListRow({ task, card, agentName, board, tabIndex, rowRef, onOpen, onKeyDown, onFocus }: {
  task: Task
  card: CardSummary | undefined
  agentName: AgentName
  /** The board's name, when it should be shown (all boards on screen and not "default"). */
  board: string | null
  tabIndex: 0 | -1
  rowRef: (element: HTMLElement | null) => void
  onOpen: (task: Task, trigger: HTMLButtonElement) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onFocus: () => void
}) {
  const priority = priorityLine(task.priority)
  const blocked = task.status === 'blocked'
  const checklist = card ? checklistBadge(card.done, card.total) : null
  // The working agent only matters while the AI works on it.
  const agent = task.status === 'running' && task.assignee ? agentName(task.assignee) : null
  const pic = picAvatar(card)
  const sub = board || task.private || agent
  const meta = blocked || checklist || pic
  return <button type="button" ref={rowRef} className="ny-row" data-blocked={blocked || undefined} data-task-key={taskKey(task)} tabIndex={tabIndex}
    aria-label={cardAriaLabel(task, card, agent, board)}
    onClick={(event) => onOpen(task, event.currentTarget)} onKeyDown={onKeyDown} onFocus={onFocus}>
    <Tooltip content={priority.label} side="top">
      <span className="ny-row-prio" role="img" data-level={priority.level} aria-label={priority.label}/>
    </Tooltip>
    <span className="ny-row-main" aria-hidden="true">
      <span className="ny-row-title" title={task.title}>{task.title}</span>
      {sub && <span className="ny-row-sub">
        {board && <span className="ny-row-board">{board}</span>}
        {task.private && <span className="ny-row-lock" title="Kartu privat"><Lock {...CARD_ICON}/>Privat</span>}
        {agent && <span className="ny-row-agent" title={`Agent: ${agent}`}><span className="ny-card-agent-dot"/><span className="ny-row-agent-name">{agent}</span></span>}
      </span>}
    </span>
    {meta && <span className="ny-row-meta" aria-hidden="true">
      {blocked && <Badge tone="danger" className="ny-row-blocked" icon={<TriangleAlert {...CARD_ICON}/>}>Tertahan</Badge>}
      {checklist && <Badge tone={checklist.full ? 'success' : 'neutral'} subtle={!checklist.full} className="ny-row-check" data-full={checklist.full || undefined} title={checklist.label}
        icon={checklist.full ? <CircleCheck {...CARD_ICON}/> : <SquareCheck {...CARD_ICON}/>}>{checklist.text}</Badge>}
      {pic && <Avatar initials={pic.initials} tone={pic.tone} size="xs" shape={pic.kind === 'team' ? 'square' : 'circle'} className="ny-row-avatar" data-kind={pic.kind} title={`PIC: ${pic.name}`}/>}
    </span>}
    <ChevronRight {...CONTROL_ICON} className="ny-row-chevron"/>
  </button>
}

/** First load: a few placeholder rows shaped like real ones (hidden from screen readers; the page says "Memuat…"). */
export function TaskListSkeleton({ rows = 6 }: { rows?: number }) {
  return <div className="ny-task-list ny-task-list--skeleton" aria-hidden="true">
    <Skeleton width="160px" height={14}/>
    {Array.from({ length: rows }, (_, at) => <span key={at} className="ny-row ny-row--skeleton">
      <span className="ny-row-prio"/>
      <span className="ny-row-main"><Skeleton width={`${70 - (at % 3) * 15}%`} height={12}/><Skeleton width="30%" height={10}/></span>
      <span className="ny-skeleton-dot"/>
    </span>)}
  </div>
}
