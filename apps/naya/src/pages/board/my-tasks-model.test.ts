import { describe, expect, it } from 'vitest'
import type { CardSummary, InboxEntry, Task } from '../../types.ts'
import { summaryIndex } from './board-model.ts'
import {
  DEFAULT_MY_FILTERS, isMyFiltered, groupCounter, myFilterChips, myGroupOf, myStatusOptions, myTasks, myTasksView, resetMyFilters, sameCard, sortMyGroup,
} from './my-tasks-model.ts'

const task = (id: string, status: string, priority?: number, board = 'default'): Task => ({ id, title: `Kartu ${id}`, status, board, ...(priority === undefined ? {} : { priority }) })
const summary = (taskId: string, pic: string | null, group: CardSummary['group'] = null, board = 'default'): CardSummary => ({ board, taskId, pic, picName: null, group, next: null, done: 0, total: 0 })
const entry = (id: string, extra: Partial<InboxEntry> = {}): InboxEntry => ({ id, board: 'default', title: `Kartu ${id}`, assignee: null, pending: 1, total: 2, waitingSince: null, stale: false, ...extra })
const ids = (tasks: Task[]) => tasks.map((item) => item.id)
const ME = { employeeId: 'e-ayu', pool: 'design' as const }

describe('Tugas Saya: which cards are mine', () => {
  const all = [task('a', 'running'), task('b', 'review'), task('c', 'todo'), task('d', 'blocked'), task('e', 'done')]
  const index = summaryIndex([summary('a', 'e-ayu'), summary('c', null, 'design'), summary('d', 'e-raka'), summary('e', 'e-raka')])

  it('takes, for staff, the cards whose PIC is me or my team plus every inbox card', () => {
    expect(ids(myTasks(all, index, [entry('b')], ME, false))).toEqual(['a', 'b', 'c'])
  })

  it('takes, for an Employee, everything the server sent (G-09: never re-filtered)', () => {
    expect(ids(myTasks(all, index, [], ME, true))).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('keeps an inbox card the task list does not carry, as a review card', () => {
    const mine = myTasks(all, index, [entry('z', { board: 'marketing', assignee: 'claude' })], ME, false)
    expect(mine.at(-1)).toEqual({ id: 'z', title: 'Kartu z', status: 'review', board: 'marketing', assignee: 'claude' })
  })

  it('matches an inbox entry to a task without a board as the "default" board', () => {
    const loose: Task = { id: 'q', title: 'Tanpa board', status: 'review' }
    expect(myTasks([loose], new Map(), [entry('q')], { employeeId: null, pool: null }, false)).toEqual([loose])
  })
})

describe('Tugas Saya: four urgency groups', () => {
  it('maps statuses to Tertahan, Perlu Review, Sedang Berjalan & Antrean and Selesai', () => {
    const cases: [string, number][] = [['blocked', 0], ['review', 1], ['running', 2], ['ready', 2], ['scheduled', 2], ['todo', 2], ['triage', 2], ['aneh', 2], ['done', 3], ['archived', 3]]
    for (const [status, group] of cases) expect(myGroupOf(status), status).toBe(group)
  })

  it('orders Tertahan and Perlu Review by priority, larger first, no priority last', () => {
    const blocked = [task('p1', 'blocked', 1), task('none', 'blocked'), task('p3', 'blocked', 3), task('p0', 'blocked', 0), task('p2', 'blocked', 2)]
    expect(ids(sortMyGroup(0, blocked))).toEqual(['p3', 'p2', 'p1', 'p0', 'none'])
    expect(ids(sortMyGroup(1, blocked))).toEqual(['p3', 'p2', 'p1', 'p0', 'none'])
  })

  it('breaks Perlu Review ties in the inbox order (over 48 hours and longest wait first)', () => {
    const review = [task('x', 'review', 2), task('y', 'review', 2), task('w', 'review', 3)]
    expect(ids(sortMyGroup(1, review, [entry('y', { stale: true }), entry('x')]))).toEqual(['w', 'y', 'x'])
  })

  it('puts running cards on top of Sedang Berjalan & Antrean, then by priority', () => {
    const active = [task('todo3', 'todo', 3), task('run1', 'running', 1), task('ready2', 'ready', 2), task('run2', 'running', 2)]
    expect(ids(sortMyGroup(2, active))).toEqual(['run2', 'run1', 'todo3', 'ready2'])
  })

  it('keeps Selesai in the server order and hides archived cards unless the status filter asks', () => {
    const mine = [task('d1', 'done', 1), task('arc', 'archived'), task('d2', 'done', 3)]
    const view = myTasksView(mine, DEFAULT_MY_FILTERS)
    expect(ids(view.groups[3]!.tasks)).toEqual(['d1', 'd2'])
    expect(view.groups[3]!.total).toBe(2)
    const archived = myTasksView(mine, { ...DEFAULT_MY_FILTERS, statuses: ['archived'] })
    expect(ids(archived.groups[3]!.tasks)).toEqual(['arc'])
    expect(archived.groups[3]!.total).toBe(3)
  })
})

describe('Tugas Saya: filters and counters', () => {
  const mine = [task('a', 'blocked', 3), task('b', 'review', 2), task('c', 'review'), task('d', 'running', 1, 'marketing'), task('e', 'done', 3)]

  it('filters by board, keeping totals per board', () => {
    const view = myTasksView(mine, { ...DEFAULT_MY_FILTERS, board: 'marketing' })
    expect(view.groups.map((group) => group.total)).toEqual([0, 0, 1, 0])
    expect(view.filtered).toBe(false)
  })

  it('filters by priority level: P3 means P3 and up, "Tanpa prioritas" means none or P0', () => {
    const high = myTasksView(mine, { ...DEFAULT_MY_FILTERS, priorities: ['high'] })
    expect(high.groups.map((group) => ids(group.tasks))).toEqual([['a'], [], [], ['e']])
    expect(high.groups.map((group) => group.total)).toEqual([1, 2, 1, 1])
    expect(high.filtered).toBe(true)
    const none = myTasksView([...mine, task('z', 'todo', 0)], { ...DEFAULT_MY_FILTERS, priorities: ['none'] })
    expect(none.groups.map((group) => ids(group.tasks))).toEqual([[], ['c'], ['z'], []])
  })

  it('filters by internal status and by search', () => {
    expect(myTasksView(mine, { ...DEFAULT_MY_FILTERS, statuses: ['running'] }).shown).toBe(1)
    expect(ids(myTasksView(mine, { ...DEFAULT_MY_FILTERS, query: '#b' }).groups[1]!.tasks)).toEqual(['b'])
  })

  it('offers the statuses of my cards on the chosen board, in Hermes order', () => {
    expect(myStatusOptions(mine, 'all').map((option) => option.label)).toEqual(['Dikerjakan', 'Ditolak / tertahan', 'Menunggu review', 'Selesai'])
    expect(myStatusOptions(mine, 'marketing').map((option) => option.value)).toEqual(['running'])
  })

  it('makes one chip per value and resets everything but the board', () => {
    const filters = { board: 'marketing', query: ' riset ', priorities: ['high'], statuses: ['review'] }
    expect(myFilterChips(filters).map((chip) => chip.label)).toEqual(['Kata kunci "riset"', 'Prioritas P3 · Tinggi', 'Status Menunggu review'])
    expect(myFilterChips(filters)[1]!.next.priorities).toEqual([])
    expect(resetMyFilters(filters)).toEqual({ ...DEFAULT_MY_FILTERS, board: 'marketing' })
    expect(isMyFiltered({ ...DEFAULT_MY_FILTERS, board: 'marketing' })).toBe(false)
  })

  it('counts a group as "{shown}", or "{shown} / {total}" while filtered', () => {
    expect(groupCounter({ total: 3, tasks: [task('a', 'review'), task('b', 'review')] }, false)).toEqual({ text: '2', label: '2 tugas' })
    expect(groupCounter({ total: 3, tasks: [task('a', 'review')] }, true)).toEqual({ text: '1 / 3', label: '1 dari 3 tugas ditampilkan' })
  })

  it('finds the card of a deep link, "default" for a task without a board', () => {
    expect(sameCard({ id: 't_1', title: 'x', status: 'review' }, { board: 'default', id: 't_1' })).toBe(true)
    expect(sameCard(task('t_1', 'review', 1, 'marketing'), { board: 'default', id: 't_1' })).toBe(false)
  })
})
