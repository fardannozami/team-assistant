// Tugas Saya (NAYA_REDESIGN_RULES.md §5.1, Fase 4): the cards that are mine, as a list grouped by what a
// person has to do next (Tertahan, Perlu Review, Sedang Berjalan & Antrean, Selesai). Pure functions only;
// MyTasks.tsx reads these.
//
// "Mine" follows the existing mechanisms, nothing new (G-09, G-27):
//   - every card the inbox (`GET /api/inbox`) lists: review cards with checklist items waiting on me,
//     as the server decides per item PIC and role;
//   - an Employee (no "allTasks" view): every card `GET /api/tasks` sends, already filtered by the server;
//   - staff: cards whose PIC is me or my team (`isMine`: `card.pic` / `card.group`, from `GET /api/cards`).
import type { CardSummary, InboxEntry, Task } from '../../types.ts'
import { statusLabel } from '../taskboard/task-labels.ts'
import {
  byPriority, isMine, matchesQuery, priorityLine, statusOptions, summaryKey, summaryOf,
  type FilterChip, type PriorityLevel, type StatusOption, type Viewer,
} from './board-model.ts'

/* ---------- Which cards are mine ---------- */

/** An inbox entry as a card, for a review card the task list does not carry (yet). Fields InboxEntry lacks stay absent. */
export const inboxTask = (entry: InboxEntry): Task => ({ id: entry.id, title: entry.title, status: 'review', board: entry.board, ...(entry.assignee ? { assignee: entry.assignee } : {}) })

/**
 * My cards: the inbox, then (Employee) everything the server sent, or (staff) the cards whose PIC is me or
 * my team. Inbox cards the list does not have are added from the inbox entry, so nothing waiting on me is lost.
 */
export function myTasks(all: Task[], index: Map<string, CardSummary>, inbox: InboxEntry[], viewer: Viewer, own: boolean): Task[] {
  const waiting = new Set(inbox.map((entry) => summaryKey(entry.board, entry.id)))
  const mine = all.filter((task) => own || (task.id && waiting.has(summaryKey(task.board, task.id))) || isMine(summaryOf(index, task), viewer))
  const listed = new Set(all.filter((task) => task.id).map((task) => summaryKey(task.board, task.id!)))
  return [...mine, ...inbox.filter((entry) => !listed.has(summaryKey(entry.board, entry.id))).map(inboxTask)]
}

/* ---------- The four urgency groups ---------- */

export interface MyGroupDef { id: string; label: string }

/** In this order on the page; Selesai is folded by default. */
export const MY_GROUPS: MyGroupDef[] = [
  { id: 'blocked', label: 'Tertahan' },
  { id: 'review', label: 'Perlu Review' },
  { id: 'active', label: 'Sedang Berjalan & Antrean' },
  { id: 'done', label: 'Selesai' },
]

/** blocked: Tertahan; review: Perlu Review; done/archived: Selesai; running, the Masuk statuses and anything unknown: Berjalan & Antrean. */
export function myGroupOf(status: string): number {
  if (status === 'blocked') return 0
  if (status === 'review') return 1
  if (status === 'done' || status === 'archived') return 3
  return 2
}

/**
 * Order inside a group (larger priority first, G-05; ties keep the incoming order):
 * - Tertahan: by priority. "lastError first" needs the detail of every blocked card, which the list never
 *   fetches (G-02, no N+1), so it is not possible here (G-76).
 * - Perlu Review: by priority; ties in the inbox order (over 48 hours first, then the longest wait).
 * - Berjalan & Antrean: running first, then by priority.
 * - Selesai: as the server sends it (a Task has no completion time).
 */
export function sortMyGroup(group: number, tasks: Task[], inbox: InboxEntry[] = []): Task[] {
  if (group === 3) return [...tasks]
  if (group === 2) return [...tasks].sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || byPriority(a, b))
  if (group === 1) {
    const at = new Map(inbox.map((entry, position) => [summaryKey(entry.board, entry.id), position]))
    const place = (task: Task) => (task.id ? at.get(summaryKey(task.board, task.id)) : undefined) ?? inbox.length
    return [...tasks].sort((a, b) => place(a) - place(b)).sort(byPriority)
  }
  return [...tasks].sort(byPriority)
}

/* ---------- Filters ---------- */

export interface MyTaskFilters {
  /** 'all' or a board slug. */
  board: string
  query: string
  /** Priority levels (priorityLine): high = P3 and up, medium = P2, low = P1, none = P0 or no priority. */
  priorities: string[]
  /** Empty: every status except `archived`. Otherwise only these. */
  statuses: string[]
}

export const DEFAULT_MY_FILTERS: MyTaskFilters = { board: 'all', query: '', priorities: [], statuses: [] }

/** Anything beyond the board switcher narrows the groups (and turns counters into "shown / total"). */
export const isMyFiltered = (filters: MyTaskFilters) => Boolean(filters.query.trim() || filters.priorities.length || filters.statuses.length)

export interface PriorityOption { value: PriorityLevel; label: string }

/** Always all four, so the choice does not jump around as cards move. */
export const PRIORITY_OPTIONS: PriorityOption[] = [
  { value: 'high', label: 'P3 · Tinggi' },
  { value: 'medium', label: 'P2 · Sedang' },
  { value: 'low', label: 'P1 · Rendah' },
  { value: 'none', label: 'Tanpa prioritas' },
]

export const priorityLabel = (value: string) => PRIORITY_OPTIONS.find((option) => option.value === value)?.label ?? value

const onBoard = (task: Task, board: string) => board === 'all' || (task.board ?? 'default') === board
const statusShown = (status: string, statuses: string[]) => (statuses.length ? statuses.includes(status) : status !== 'archived')

export interface MyGroup {
  index: number
  id: string
  label: string
  /** Cards of this group on the chosen board, before search/priority/status (archived only when asked for). */
  total: number
  /** The rows to show, in order. */
  tasks: Task[]
}

export interface MyTasksView { groups: MyGroup[]; filtered: boolean; shown: number; total: number }

/** My cards on the chosen board in the four groups, with counters (`{shown}`, or `{shown} / {total}` while filtered). */
export function myTasksView(mine: Task[], filters: MyTaskFilters, inbox: InboxEntry[] = []): MyTasksView {
  const scoped = mine.filter((task) => onBoard(task, filters.board))
  const wantsArchived = filters.statuses.includes('archived')
  const counted = scoped.filter((task) => task.status !== 'archived' || wantsArchived)
  const visible = scoped.filter((task) => statusShown(task.status, filters.statuses)
    && matchesQuery(task, filters.query)
    && (!filters.priorities.length || filters.priorities.includes(priorityLine(task.priority).level)))
  const groups = MY_GROUPS.map((group, at): MyGroup => ({
    index: at,
    id: group.id,
    label: group.label,
    total: counted.filter((task) => myGroupOf(task.status) === at).length,
    tasks: sortMyGroup(at, visible.filter((task) => myGroupOf(task.status) === at), inbox),
  }))
  return { groups, filtered: isMyFiltered(filters), shown: visible.length, total: counted.length }
}

/** A group's count badge: "{shown}", or "{shown} / {total}" while a filter is on. */
export function groupCounter(group: Pick<MyGroup, 'total' | 'tasks'>, filtered: boolean): { text: string; label: string } {
  const shown = group.tasks.length
  if (!filtered) return { text: String(shown), label: `${shown} tugas` }
  return { text: `${shown} / ${group.total}`, label: `${shown} dari ${group.total} tugas ditampilkan` }
}

export const MY_FILTERED_EMPTY = 'Tidak ada tugas yang cocok dengan filter saat ini.'

/** Status choices: the statuses among my cards on the chosen board, in Hermes order. */
export const myStatusOptions = (mine: Task[], board: string): StatusOption[] => statusOptions(mine.filter((task) => onBoard(task, board)))

/** One removable chip per active value (the board stays in the switcher). */
export function myFilterChips(filters: MyTaskFilters): FilterChip<MyTaskFilters>[] {
  const query = filters.query.trim()
  return [
    ...(query ? [{ id: 'query', label: `Kata kunci "${query}"`, next: { ...filters, query: '' } }] : []),
    ...filters.priorities.map((value) => ({ id: `priority:${value}`, label: `Prioritas ${priorityLabel(value)}`, next: { ...filters, priorities: filters.priorities.filter((item) => item !== value) } })),
    ...filters.statuses.map((value) => ({ id: `status:${value}`, label: `Status ${statusLabel(value)}`, next: { ...filters, statuses: filters.statuses.filter((item) => item !== value) } })),
  ]
}

/** Reset keeps the board the person is looking at. */
export const resetMyFilters = (filters: MyTaskFilters): MyTaskFilters => ({ ...DEFAULT_MY_FILTERS, board: filters.board })

/** Finds a card by the deep link `#/my-tasks/<board>/<id>`. */
export const sameCard = (task: Task, link: { board: string; id: string }) => task.id === link.id && (task.board ?? 'default') === link.board
