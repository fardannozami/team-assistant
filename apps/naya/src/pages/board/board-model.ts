// Papan Tugas (NAYA_REDESIGN_RULES.md §4.2–4.4): which column a card sits in, its order, the filters
// and counters, and the words a card shows. Pure functions only; the components read these.
import { NEXT_LABEL, orderedStatuses, teamLabel } from '../../format.ts'
import { avatarTone, TEAM_TONE, type AvatarTone } from '../../components/ny-ui/avatar-tone.ts'
import { initialsOf } from '../../design/shell-model.ts'
import { STAGES, stageOf } from '../../pipeline.ts'
import type { CardSummary, KanbanBoard, Member, NayaPool, Task, TaskDetail } from '../../types.ts'
import { blockedBy, statusLabel } from '../taskboard/task-labels.ts'

/* ---------- Joining a task with its human side ---------- */

/** The key `/api/cards` uses for a task: its board ("default" when the snapshot has none) and id. */
export const summaryKey = (board: string | undefined, id: string) => `${board ?? 'default'}:${id}`

/** Card summaries by task, as PipelineColumns joins them (`card.taskId === task.id && card.board === (task.board ?? 'default')`). */
export function summaryIndex(cards: CardSummary[]): Map<string, CardSummary> {
  return new Map(cards.map((card) => [summaryKey(card.board, card.taskId), card]))
}

export const summaryOf = (index: Map<string, CardSummary>, task: Task) => (task.id ? index.get(summaryKey(task.board, task.id)) : undefined)

/** A stable key for a card on the board; a task without an id falls back to its title. */
export const taskKey = (task: Task) => `${task.board ?? ''}/${task.id ?? `~${task.title}`}`

/* ---------- Filters ---------- */

/** PIC filter values: a person's employee id, a whole team, or nobody yet. */
export const NO_PIC = 'none'
export const groupPic = (group: Exclude<NayaPool, 'review'>) => `group:${group}`

export interface BoardFilters {
  /** 'all' or a board slug (the switcher in the top bar). */
  board: string
  query: string
  pics: string[]
  /** Empty: every status except `archived`. Otherwise only these. */
  statuses: string[]
  /** "PIC Saya": cards whose PIC is me or my team. */
  mine: boolean
}

export const DEFAULT_FILTERS: BoardFilters = { board: 'all', query: '', pics: [], statuses: [], mine: false }

/** Anything beyond the board switcher narrows the columns (and turns counters into "shown / total"). */
export const isFiltered = (filters: BoardFilters) => Boolean(filters.query.trim() || filters.pics.length || filters.statuses.length || filters.mine)

/** Who I am for "PIC Saya": my employee record and the team (pool) it belongs to. */
export interface Viewer { employeeId: string | null; pool: NayaPool | null }

export function viewerOf(employeeId: string | null | undefined, people: Member[]): Viewer {
  const id = employeeId ?? null
  return { employeeId: id, pool: (id && people.find((member) => member.id === id)?.pool) || null }
}

export const picValue = (card: CardSummary | undefined) => (card?.pic ? card.pic : card?.group ? groupPic(card.group) : NO_PIC)

/** `card.pic === me || card.group === my team` (G-09: the list only knows the card's PIC, not its items'). */
export function isMine(card: CardSummary | undefined, viewer: Viewer): boolean {
  if (!card) return false
  return Boolean((viewer.employeeId && card.pic === viewer.employeeId) || (card.group && card.group === viewer.pool))
}

/** Title or id, case-insensitive; "#t_120" finds t_120. */
export function matchesQuery(task: Task, query: string): boolean {
  const needle = query.trim().toLowerCase().replace(/^#/, '')
  if (!needle) return true
  return task.title.toLowerCase().includes(needle) || (task.id ?? '').toLowerCase().includes(needle)
}

const onBoard = (task: Task, board: string) => board === 'all' || (task.board ?? 'default') === board

/** Archived cards stay out of Selesai unless the status filter asks for them (G-28). */
const statusShown = (status: string, statuses: string[]) => (statuses.length ? statuses.includes(status) : status !== 'archived')

/* ---------- Columns ---------- */

/** Larger number first (G-05); no priority last; Array.prototype.sort is stable, so ties keep the server order. */
const rank = (task: Task) => task.priority ?? Number.NEGATIVE_INFINITY
export const byPriority = (a: Task, b: Task) => (rank(a) === rank(b) ? 0 : rank(b) > rank(a) ? 1 : -1)

/** Masuk and Review by priority; Dikerjakan AI with blocked cards on top; Selesai as the server sends it. */
export function sortColumn(stage: number, tasks: Task[]): Task[] {
  if (stage === 3) return [...tasks]
  if (stage === 1) return [...tasks].sort((a, b) => Number(b.status === 'blocked') - Number(a.status === 'blocked') || byPriority(a, b))
  return [...tasks].sort(byPriority)
}

export interface BoardColumn {
  index: number
  id: string
  label: string
  /** Cards of this column on the active board, before search/PIC/status (archived only when asked for). */
  total: number
  /** The cards to show, in order. */
  tasks: Task[]
}

export interface BoardView { columns: BoardColumn[]; filtered: boolean; shown: number; total: number }

export function boardView(all: Task[], index: Map<string, CardSummary>, filters: BoardFilters, viewer: Viewer): BoardView {
  const scoped = all.filter((task) => onBoard(task, filters.board))
  const wantsArchived = filters.statuses.includes('archived')
  const counted = scoped.filter((task) => task.status !== 'archived' || wantsArchived)
  const visible = scoped.filter((task) => {
    const card = summaryOf(index, task)
    return statusShown(task.status, filters.statuses)
      && matchesQuery(task, filters.query)
      && (!filters.pics.length || filters.pics.includes(picValue(card)))
      && (!filters.mine || isMine(card, viewer))
  })
  const columns = STAGES.map((stage, stageIndex): BoardColumn => ({
    index: stageIndex,
    id: stage.id,
    label: stage.label,
    total: counted.filter((task) => stageOf(task.status) === stageIndex).length,
    tasks: sortColumn(stageIndex, visible.filter((task) => stageOf(task.status) === stageIndex)),
  }))
  return { columns, filtered: isFiltered(filters), shown: visible.length, total: counted.length }
}

/** Column counter: "{total}", or "{shown} / {total}" while a filter is on. */
/** The phone tabs are 4 equal cells on one row at 375px, so "Dikerjakan AI" shows as "AI" (the full name stays for screen readers). */
export const TAB_LABEL: Record<string, string> = { work: 'AI' }

export function columnCounter(column: Pick<BoardColumn, 'total' | 'tasks'>, filtered: boolean): { text: string; label: string } {
  const shown = column.tasks.length
  if (!filtered) return { text: String(column.total), label: `${column.total} kartu` }
  return { text: `${shown} / ${column.total}`, label: `${shown} dari ${column.total} kartu ditampilkan` }
}

/** Empty column: nothing there at all, or nothing that matches the filter. */
export function columnEmpty(column: Pick<BoardColumn, 'total' | 'tasks'>): 'none' | 'filtered' | null {
  if (column.tasks.length) return null
  return column.total ? 'filtered' : 'none'
}

/** DOM ids of a column and of its phone tab (the tab panel is labelled by its tab). */
export const columnDomId = (id: string) => `ny-col-${id}`
export const tabDomId = (id: string) => `ny-tab-${id}`

/** Mobile opens on Review when something waits there, else on Masuk. */
export const defaultTab = (columns: Pick<BoardColumn, 'tasks'>[]) => (columns[2]?.tasks.length ? 2 : 0)

/* ---------- Top bar options ---------- */

export interface BoardOption { slug: string; name: string; current: boolean; count: number }

/** Board switcher: counts are the open cards this person can see on it (G-36). */
export function boardOptions(boards: KanbanBoard[], all: Task[]): BoardOption[] {
  return boards.map((board) => ({ slug: board.slug, name: board.name, current: board.current, count: all.filter((task) => (task.board ?? 'default') === board.slug && task.status !== 'archived').length }))
}

export interface PicOption { value: string; label: string; presence?: Member['presence'] }

/** PIC filter choices from the cards on the board: people (A–Z), then teams, then "Tanpa PIC". */
export function picOptions(tasks: Task[], index: Map<string, CardSummary>, people: Member[], withPresence: boolean): PicOption[] {
  const persons = new Map<string, PicOption>()
  const groups = new Set<Exclude<NayaPool, 'review'>>()
  let none = false
  for (const task of tasks) {
    const card = summaryOf(index, task)
    if (card?.pic) {
      if (!persons.has(card.pic)) {
        const member = people.find((item) => item.id === card.pic)
        persons.set(card.pic, { value: card.pic, label: card.picName ?? member?.name ?? card.pic, ...(withPresence && member ? { presence: member.presence } : {}) })
      }
    } else if (card?.group) groups.add(card.group)
    else none = true
  }
  return [
    ...[...persons.values()].sort((a, b) => a.label.localeCompare(b.label, 'id')),
    ...(['design', 'development'] as const).filter((group) => groups.has(group)).map((group) => ({ value: groupPic(group), label: teamLabel(group) })),
    ...(none ? [{ value: NO_PIC, label: 'Tanpa PIC' }] : []),
  ]
}

export interface StatusOption { value: string; label: string }

/** Status filter choices: the statuses on the board, in Hermes order (`archived` included when present). */
export const statusOptions = (tasks: Task[]): StatusOption[] => orderedStatuses(new Set(tasks.map((task) => task.status))).map((status) => ({ value: status, label: statusLabel(status) }))

/** A removable chip: what it says and the filters once it is removed (Papan Tugas and Tugas Saya). */
export interface FilterChip<F = BoardFilters> { id: string; label: string; next: F }

/** One removable chip per active value (board stays in the switcher). */
export function filterChips(filters: BoardFilters, picLabel: (value: string) => string): FilterChip[] {
  const query = filters.query.trim()
  return [
    ...(query ? [{ id: 'query', label: `Kata kunci "${query}"`, next: { ...filters, query: '' } }] : []),
    ...(filters.mine ? [{ id: 'mine', label: 'PIC Saya', next: { ...filters, mine: false } }] : []),
    ...filters.pics.map((value) => ({ id: `pic:${value}`, label: `PIC ${picLabel(value)}`, next: { ...filters, pics: filters.pics.filter((item) => item !== value) } })),
    ...filters.statuses.map((value) => ({ id: `status:${value}`, label: `Status ${statusLabel(value)}`, next: { ...filters, statuses: filters.statuses.filter((item) => item !== value) } })),
  ]
}

/** Reset keeps the board the person is looking at. */
export const resetFilters = (filters: BoardFilters): BoardFilters => ({ ...DEFAULT_FILTERS, board: filters.board })

export const toggle = (values: string[], value: string) => (values.includes(value) ? values.filter((item) => item !== value) : [...values, value])

/* ---------- What a card says ---------- */

/**
 * The priority line every card carries (and the dot in the detail's summary): P3+ high (red), P2 medium
 * (amber), P1 low (blue), P0 or none a quiet grey line, so every title starts at the same height
 * (G-05: a larger number is more important). `label` is both the tooltip and the accessible name.
 */
export type PriorityLevel = 'high' | 'medium' | 'low' | 'none'
export function priorityLine(priority: number | null | undefined): { level: PriorityLevel; label: string } {
  if (!priority || priority < 1) return { level: 'none', label: 'Tanpa prioritas' }
  if (priority >= 3) return { level: 'high', label: `Prioritas Tinggi (P${priority})` }
  return priority === 2 ? { level: 'medium', label: 'Prioritas Sedang (P2)' } : { level: 'low', label: 'Prioritas Rendah (P1)' }
}

/** The checklist badge on a card: "0/8", "1/3", or "8/8" (green) once every item is done (G-08). */
export function checklistBadge(done: number, total: number): { text: string; full: boolean; label: string } | null {
  if (total <= 0) return null
  const count = Math.max(0, Math.min(done, total))
  if (count === total) return { text: `${total}/${total}`, full: true, label: `Checklist: semua ${total} item selesai` }
  return { text: `${count}/${total}`, full: false, label: `Checklist: ${count} dari ${total} item selesai` }
}

/**
 * The round PIC avatar on a card: a person's initials, or a team badge for "Semua Designer/Developer",
 * with its colour tone (avatarTone / TEAM_TONE).
 * Nobody yet: no avatar at all (the corner stays empty).
 */
export function picAvatar(card: CardSummary | undefined): { initials: string; name: string; kind: 'person' | 'team'; tone: AvatarTone } | null {
  const name = card?.picName ?? card?.pic
  // Colour by the person's id (stable even if the display name changes), else by name; teams by role.
  if (name) return { initials: initialsOf(name), name, kind: 'person', tone: avatarTone(card?.pic ?? name) }
  if (card?.group) return { initials: card.group === 'design' ? 'DS' : 'DV', name: teamLabel(card.group), kind: 'team', tone: TEAM_TONE[card.group] }
  return null
}

/**
 * What a screen reader hears for a card. The button's aria-label replaces its content, so everything
 * the card shows (and what the clean card no longer shows) is said here, in reading order.
 */
export function cardAriaLabel(task: Pick<Task, 'title' | 'status' | 'priority' | 'private'>, card: CardSummary | undefined, agent: string | null, board?: string | null): string {
  const priority = priorityLine(task.priority)
  const checklist = card ? checklistBadge(card.done, card.total) : null
  const pic = picAvatar(card)
  return [
    task.title,
    board && `Board ${board}`,
    statusLabel(task.status),
    priority.level !== 'none' && priority.label,
    checklist?.label,
    task.private && 'Kartu privat',
    agent && `Agent ${agent}`,
    pic && `PIC ${pic.name}`,
    'Buka detail tugas.',
  ].filter(Boolean).join('. ')
}

/** The human PIC on a card: a person, a whole team, or nobody yet. "PIC" is never the AI (G-10). */
export function picText(card: CardSummary | undefined): { text: string; kind: 'person' | 'team' | 'none' } {
  if (card?.picName) return { text: card.picName, kind: 'person' }
  if (card?.pic) return { text: card.pic, kind: 'person' }
  if (card?.group) return { text: teamLabel(card.group), kind: 'team' }
  return { text: 'Belum ada PIC', kind: 'none' }
}

/** Where the card goes after review; "none" is not shown on a card. */
export function nextText(card: CardSummary | undefined): string | null {
  const next = card?.next
  if (!next || next.step === 'none') return null
  const who = next.suggested ? ` · ${next.suggested.name}${next.pic ? '' : ' (saran)'}` : ''
  return `${NEXT_LABEL[next.step]}${who}`
}

/* ---------- Blocked cards in the detail (G-03) ---------- */

export type BlockedKind = 'failed' | 'rejected' | 'needs-answer'

/** Only from a loaded TaskDetail: the list never fetches details (G-02). */
export function blockedKind(detail: Pick<TaskDetail, 'lastError' | 'comments'>): BlockedKind {
  if (detail.lastError?.trim()) return 'failed'
  return blockedBy(detail.comments) === 'rejected' ? 'rejected' : 'needs-answer'
}

export const BLOCKED_TITLE: Record<BlockedKind, string> = {
  failed: 'Agent gagal · Perlu tindakan',
  rejected: 'Ditolak · Perlu arahan',
  'needs-answer': 'Butuh jawaban Anda',
}
