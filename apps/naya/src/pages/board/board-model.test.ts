import { describe, expect, it } from 'vitest'
import type { CardSummary, Member, Task } from '../../types.ts'
import {
  blockedKind, BLOCKED_TITLE, boardOptions, boardView, checklistBadge, cardAriaLabel, columnCounter, columnEmpty, DEFAULT_FILTERS, defaultTab,
  filterChips, groupPic, isFiltered, isMine, matchesQuery, nextText, NO_PIC, picOptions, picAvatar, picText, priorityLine, resetFilters,
  sortColumn, statusOptions, summaryIndex, toggle, viewerOf, type BoardFilters,
} from './board-model.ts'
import { avatarTone } from '../../components/ny-ui/avatar-tone.ts'
import {
  ARCHIVE_COLUMN, ARCHIVE_LIMIT, ARCHIVE_OPEN_KEY, archiveCan, archiveCount, archivedAriaLabel, archivedFromText, archivedWhen, archiveDoneText, archiveTitle, archiveView,
  DELETE_DESCRIPTION, DELETE_DONE_DESCRIPTION, DELETE_GONE, DELETE_TITLE, deleteCard, deleteDescription, keyAfterDelete, mayDelete, readArchiveOpen, restoreDoneText, writeArchiveOpen,
  type ArchivedTask,
} from './archive-model.ts'

const task = (id: string, status: string, extra: Partial<Task> = {}): Task => ({ id, title: `Tugas ${id}`, status, board: 'default', ...extra })
const card = (taskId: string, extra: Partial<CardSummary> = {}): CardSummary => ({ board: 'default', taskId, pic: null, picName: null, group: null, next: null, done: 0, total: 0, ...extra })
const member = (id: string, name: string, pool: Member['pool'], presence: Member['presence'] = 'standby'): Member => ({ id, name, team: null, lead: null, pool, presence, userId: null, load: 0 })
const ids = (tasks: Task[]) => tasks.map((item) => item.id)
const nobody = { employeeId: null, pool: null }
const filters = (patch: Partial<BoardFilters>): BoardFilters => ({ ...DEFAULT_FILTERS, ...patch })

const TASKS: Task[] = [
  task('a', 'triage', { priority: 1 }),
  task('b', 'todo', { priority: 3 }),
  task('c', 'mystery'),
  task('d', 'running', { priority: 3 }),
  task('e', 'blocked', { priority: 1 }),
  task('f', 'blocked', { priority: 2 }),
  task('g', 'review', { priority: 2 }),
  task('h', 'done', { priority: 1 }),
  task('i', 'archived'),
  task('j', 'done', { priority: 3 }),
  task('m1', 'review', { board: 'marketing', priority: 5 }),
]
const CARDS = summaryIndex([
  card('a', { pic: 'e-ayu', picName: 'Ayu' }),
  card('d', { group: 'design' }),
  card('g', { pic: 'e-raka', picName: 'Raka Pratama', done: 0, total: 8 }),
  card('m1', { board: 'marketing', pic: 'e-ayu', picName: 'Ayu' }),
])

describe('columns', () => {
  it('puts each status in its column, unknown statuses in Masuk, archived nowhere by default', () => {
    const view = boardView(TASKS, CARDS, DEFAULT_FILTERS, nobody)
    expect(view.columns.map((column) => column.label)).toEqual(['Masuk', 'Dikerjakan AI', 'Review', 'Selesai'])
    expect(view.columns.map((column) => ids(column.tasks))).toEqual([['b', 'a', 'c'], ['f', 'e', 'd'], ['m1', 'g'], ['h', 'j']])
    expect(view.columns.map((column) => column.total)).toEqual([3, 3, 2, 2])
    expect(view.filtered).toBe(false)
  })

  it('shows archived cards in Selesai only when the status filter asks for them', () => {
    const view = boardView(TASKS, CARDS, filters({ statuses: ['archived'] }), nobody)
    expect(ids(view.columns[3]!.tasks)).toEqual(['i'])
    expect(view.columns[3]!.total).toBe(3)
    expect(view.columns.slice(0, 3).every((column) => column.tasks.length === 0)).toBe(true)
  })

  it('sorts by priority descending, no priority last, ties in server order', () => {
    const tied = [task('x', 'todo'), task('y', 'todo', { priority: 2 }), task('z', 'todo', { priority: 2 }), task('w', 'todo', { priority: 0 })]
    expect(ids(sortColumn(0, tied))).toEqual(['y', 'z', 'w', 'x'])
  })

  it('keeps blocked cards on top of Dikerjakan AI and Selesai in server order', () => {
    const work = [task('r1', 'running', { priority: 5 }), task('b1', 'blocked'), task('b2', 'blocked', { priority: 1 })]
    expect(ids(sortColumn(1, work))).toEqual(['b2', 'b1', 'r1'])
    const done = [task('d1', 'done', { priority: 1 }), task('d2', 'done', { priority: 3 })]
    expect(ids(sortColumn(3, done))).toEqual(['d1', 'd2'])
  })

  it('scopes to one board', () => {
    const view = boardView(TASKS, CARDS, filters({ board: 'marketing' }), nobody)
    expect(view.columns.map((column) => ids(column.tasks))).toEqual([[], [], ['m1'], []])
    expect(view.total).toBe(1)
  })

  it('opens the mobile tabs on Review when it has cards, else Masuk', () => {
    expect(defaultTab(boardView(TASKS, CARDS, DEFAULT_FILTERS, nobody).columns)).toBe(2)
    expect(defaultTab(boardView(TASKS, CARDS, filters({ board: 'none' }), nobody).columns)).toBe(0)
  })
})

describe('filters and counters', () => {
  it('searches title or id, with or without #', () => {
    expect(matchesQuery(task('t_120', 'review'), '#T_12')).toBe(true)
    expect(matchesQuery({ title: 'Landing page promo', status: 'todo' }, 'PROMO')).toBe(true)
    expect(matchesQuery(task('t_1', 'todo'), 'zzz')).toBe(false)
    expect(matchesQuery(task('t_1', 'todo'), '   ')).toBe(true)
  })

  it('filters by PIC, team and no PIC (OR within, AND across)', () => {
    const byPic = boardView(TASKS, CARDS, filters({ pics: ['e-ayu', groupPic('design')] }), nobody)
    expect(byPic.columns.flatMap((column) => ids(column.tasks))).toEqual(['a', 'd', 'm1'])
    const none = boardView(TASKS, CARDS, filters({ pics: [NO_PIC], query: 'tugas b' }), nobody)
    expect(none.columns.flatMap((column) => ids(column.tasks))).toEqual(['b'])
  })

  it('counts "shown / total" per column while filtering', () => {
    const view = boardView(TASKS, CARDS, filters({ statuses: ['blocked'] }), nobody)
    const work = view.columns[1]!
    expect(columnCounter(work, view.filtered)).toEqual({ text: '2 / 3', label: '2 dari 3 kartu ditampilkan' })
    expect(columnCounter(view.columns[0]!, view.filtered).text).toBe('0 / 3')
    expect(columnEmpty(view.columns[0]!)).toBe('filtered')
    expect(columnCounter(work, false)).toEqual({ text: '3', label: '3 kartu' })
    expect(columnEmpty({ total: 0, tasks: [] })).toBe('none')
    expect(columnEmpty(work)).toBeNull()
  })

  it('PIC Saya: my cards and my team\'s cards', () => {
    const viewer = viewerOf('e-ayu', [member('e-ayu', 'Ayu', 'design')])
    expect(viewer).toEqual({ employeeId: 'e-ayu', pool: 'design' })
    expect(isMine(card('x', { pic: 'e-ayu' }), viewer)).toBe(true)
    expect(isMine(card('x', { group: 'design' }), viewer)).toBe(true)
    expect(isMine(card('x', { group: 'development' }), viewer)).toBe(false)
    expect(isMine(undefined, viewer)).toBe(false)
    expect(isMine(card('x'), viewerOf(null, []))).toBe(false)
    const view = boardView(TASKS, CARDS, filters({ mine: true }), viewer)
    expect(view.columns.flatMap((column) => ids(column.tasks))).toEqual(['a', 'd', 'm1'])
  })

  it('knows when anything beyond the board narrows the view, and resets to the board', () => {
    expect(isFiltered(filters({ board: 'marketing' }))).toBe(false)
    expect(isFiltered(filters({ query: '  ' }))).toBe(false)
    expect(isFiltered(filters({ mine: true }))).toBe(true)
    expect(resetFilters(filters({ board: 'marketing', query: 'x', pics: ['a'], statuses: ['done'], mine: true }))).toEqual(filters({ board: 'marketing' }))
    expect(toggle(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggle(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('offers PIC, status and board choices from what is on the board', () => {
    const people = [member('e-ayu', 'Ayu', 'design', 'working'), member('e-raka', 'Raka Pratama', 'review')]
    expect(picOptions(TASKS, CARDS, people, true)).toEqual([
      { value: 'e-ayu', label: 'Ayu', presence: 'working' },
      { value: 'e-raka', label: 'Raka Pratama', presence: 'standby' },
      { value: 'group:design', label: 'Semua Designer' },
      { value: 'none', label: 'Tanpa PIC' },
    ])
    expect(picOptions(TASKS, CARDS, people, false)[0]).toEqual({ value: 'e-ayu', label: 'Ayu' })
    expect(statusOptions(TASKS).map((option) => option.value)).toEqual(['triage', 'todo', 'running', 'blocked', 'review', 'done', 'archived', 'mystery'])
    expect(statusOptions([task('x', 'blocked')])).toEqual([{ value: 'blocked', label: 'Ditolak / tertahan' }])
    expect(boardOptions([{ slug: 'default', name: 'Default', current: true, total: 99 }, { slug: 'marketing', name: 'Marketing', current: false, total: 7 }], TASKS))
      .toEqual([{ slug: 'default', name: 'Default', current: true, count: 9 }, { slug: 'marketing', name: 'Marketing', current: false, count: 1 }])
  })

  it('makes one removable chip per active value', () => {
    const active = filters({ query: ' promo ', mine: true, pics: ['e-ayu'], statuses: ['blocked'] })
    const chips = filterChips(active, (value) => (value === 'e-ayu' ? 'Ayu' : value))
    expect(chips.map((chip) => chip.label)).toEqual(['Kata kunci "promo"', 'PIC Saya', 'PIC Ayu', 'Status Ditolak / tertahan'])
    expect(chips[2]!.next).toEqual({ ...active, pics: [] })
    expect(filterChips(DEFAULT_FILTERS, String)).toEqual([])
  })
})

describe('what a card says', () => {
  it('badges checklist progress, green only when every item is done (G-08)', () => {
    expect(checklistBadge(0, 8)).toEqual({ text: '0/8', full: false, label: 'Checklist: 0 dari 8 item selesai' })
    expect(checklistBadge(1, 3)).toEqual({ text: '1/3', full: false, label: 'Checklist: 1 dari 3 item selesai' })
    expect(checklistBadge(8, 8)).toEqual({ text: '8/8', full: true, label: 'Checklist: semua 8 item selesai' })
    expect(checklistBadge(9, 8)?.text).toBe('8/8')
    expect(checklistBadge(0, 0)).toBeNull()
  })

  it('draws a priority line for every card: P3+ high, P2 medium, P1 low, P0 or none grey (G-05)', () => {
    expect([undefined, null, 0, -1, 1, 2, 3, 5].map((priority) => priorityLine(priority).level)).toEqual(['none', 'none', 'none', 'none', 'low', 'medium', 'high', 'high'])
    expect([undefined, 0, 1, 2, 3, 7].map((priority) => priorityLine(priority).label)).toEqual([
      'Tanpa prioritas', 'Tanpa prioritas', 'Prioritas Rendah (P1)', 'Prioritas Sedang (P2)', 'Prioritas Tinggi (P3)', 'Prioritas Tinggi (P7)',
    ])
  })

  it('puts a round PIC avatar in the corner, or nothing when nobody is PIC yet', () => {
    expect(picAvatar(card('x', { pic: 'e-ayu', picName: 'Ayu Lestari' }))).toEqual({ initials: 'AL', name: 'Ayu Lestari', kind: 'person', tone: avatarTone('e-ayu') })
    expect(picAvatar(card('x', { pic: 'e-ayu' }))).toEqual({ initials: 'E', name: 'e-ayu', kind: 'person', tone: avatarTone('e-ayu') })
    expect(picAvatar(card('x', { group: 'development' }))).toEqual({ initials: 'DV', name: 'Semua Developer', kind: 'team', tone: 6 })
    expect(picAvatar(card('x', { group: 'design' }))).toMatchObject({ initials: 'DS', tone: 4 })
    expect(picAvatar(card('x'))).toBeNull()
    expect(picAvatar(undefined)).toBeNull()
  })

  it('says everything the clean card shows (and hides) to screen readers', () => {
    expect(cardAriaLabel({ title: 'Draf proposal', status: 'review', priority: 3, private: true }, card('x', { picName: 'Ayu Lestari', pic: 'e-ayu', done: 2, total: 5 }), null))
      .toBe('Draf proposal. Menunggu review. Prioritas Tinggi (P3). Checklist: 2 dari 5 item selesai. Kartu privat. PIC Ayu Lestari. Buka detail tugas.')
    expect(cardAriaLabel({ title: 'Crawler', status: 'running', priority: 1 }, undefined, 'Coder')).toBe('Crawler. Dikerjakan. Prioritas Rendah (P1). Agent Coder. Buka detail tugas.')
    expect(cardAriaLabel({ title: 'Biasa', status: 'todo' }, undefined, null)).toBe('Biasa. Antri. Buka detail tugas.')
  })

  it('names the human PIC and the next team, never the AI', () => {
    expect(picText(card('x', { pic: 'e-ayu', picName: 'Ayu' }))).toEqual({ text: 'Ayu', kind: 'person' })
    expect(picText(card('x', { group: 'development' }))).toEqual({ text: 'Semua Developer', kind: 'team' })
    expect(picText(undefined)).toEqual({ text: 'Belum ada PIC', kind: 'none' })
    expect(nextText(card('x', { next: { step: 'development', pic: null, suggested: { id: 'e-fajar', name: 'Fajar', presence: 'standby' } } }))).toBe('Lanjut ke Developer · Fajar (saran)')
    expect(nextText(card('x', { next: { step: 'design', pic: 'e-ayu', suggested: { id: 'e-ayu', name: 'Ayu', presence: 'working' } } }))).toBe('Lanjut ke Designer · Ayu')
    expect(nextText(card('x', { next: { step: 'none', pic: null, suggested: null } }))).toBeNull()
  })

  it('tells the three blocked kinds apart from a loaded detail (G-03)', () => {
    const rejected = [{ author: 'naya', body: 'BLOCKED: [Ditolak oleh Raka] kurang data' }]
    expect(blockedKind({ lastError: 'Timeout', comments: rejected })).toBe('failed')
    expect(blockedKind({ lastError: '  ', comments: rejected })).toBe('rejected')
    expect(blockedKind({ comments: [{ author: 'agent', body: 'BLOCKED: Perlu keputusan harga' }] })).toBe('needs-answer')
    expect(BLOCKED_TITLE).toEqual({ failed: 'Agent gagal · Perlu tindakan', rejected: 'Ditolak · Perlu arahan', 'needs-answer': 'Butuh jawaban Anda' })
  })
})

describe('Arsip, the fifth column', () => {
  const archived = (id: string, extra: Partial<ArchivedTask> = {}): ArchivedTask => ({ id, title: `Arsip ${id}`, status: 'archived', board: 'default', ...extra })
  const ARCHIVED = [archived('x1', { archivedAt: '2026-12-20T03:00:00.000Z' }), archived('x2', { title: 'Riset harga kopi' }), archived('x3', { board: 'marketing' })]

  it('sits right of Selesai, never in the four flow stages', () => {
    expect(ARCHIVE_COLUMN).toEqual({ index: 4, id: 'archived', label: 'Arsip' })
    expect(boardView(TASKS, CARDS, DEFAULT_FILTERS, nobody).columns.map((column) => column.id)).not.toContain('archived')
  })

  it('counts the archived cards of the boards in view, unknown when the API does not say', () => {
    const boards = [{ slug: 'default', name: 'Default', current: true, total: 3, archived: 4 }, { slug: 'marketing', name: 'Marketing', current: false, total: 1, archived: 2 }]
    expect(archiveCount(boards, 'all')).toBe(6)
    expect(archiveCount(boards, 'marketing')).toBe(2)
    expect(archiveCount([{ slug: 'default', name: 'Default', current: true, total: 3 }], 'all')).toBeUndefined()
    expect(archiveTitle(6)).toBe('Arsip (6)')
    expect(archiveTitle(0)).toBe('Arsip (0)')
    expect(archiveTitle(undefined)).toBe('Arsip')
  })

  it('narrows by board and search only (PIC, status and PIC Saya do not apply)', () => {
    const view = archiveView(ARCHIVED, filters({ board: 'default', pics: ['e-ayu'], statuses: ['review'] }), 9, true)
    expect(ids(view.tasks)).toEqual(['x1', 'x2'])
    expect(view.total).toBe(2) // loaded: what is there, not the counter
    expect(view.filtered).toBe(false)
    const searched = archiveView(ARCHIVED, filters({ query: 'kopi' }), 3, true)
    expect(ids(searched.tasks)).toEqual(['x2'])
    expect(searched.filtered).toBe(true)
    expect(searched.total).toBe(3)
    // Before the list arrives the counter says how many; a list cut at the limit is not the whole story.
    expect(archiveView([], DEFAULT_FILTERS, 5, false).total).toBe(5)
    const full = Array.from({ length: ARCHIVE_LIMIT }, (_, at) => archived(`y${at}`))
    expect(archiveView(full, DEFAULT_FILTERS, 260, true).total).toBe(260)
  })

  it('remembers open or folded on this device under its own key (folded by default)', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } }
    expect(ARCHIVE_OPEN_KEY.startsWith('mc.')).toBe(false)
    expect(readArchiveOpen(storage)).toBe(false)
    writeArchiveOpen(true, storage)
    expect(readArchiveOpen(storage)).toBe(true)
    writeArchiveOpen(false, storage)
    expect(readArchiveOpen(storage)).toBe(false)
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(readArchiveOpen(broken)).toBe(false)
    expect(() => writeArchiveOpen(true, broken)).not.toThrow()
  })

  it('says when, by whom and from which status a card was archived', () => {
    const now = Date.parse('2026-12-20T05:00:00.000Z')
    const card = archived('x1', { title: 'Proposal lama', archivedAt: '2026-12-20T03:00:00.000Z', archivedBy: 'Raka Pratama', archivedFrom: 'review', priority: 3 })
    const when = archivedWhen(card, now)
    expect(when.text).toBe('Diarsipkan 2 jam yang lalu')
    expect(when.title).toMatch(/^Diarsipkan .+ oleh Raka Pratama$/)
    expect(archivedWhen({}, now)).toEqual({ text: 'Diarsipkan' })
    expect(archivedFromText('review')).toBe('Dari Menunggu review')
    expect(archivedFromText(null)).toBeUndefined()
    expect(archivedAriaLabel(card, 'marketing', now)).toBe('Proposal lama. Board marketing. Diarsipkan 2 jam yang lalu oleh Raka Pratama. Dari Menunggu review. Prioritas Tinggi (P3). Buka detail tugas.')
  })

  it('reads who may archive, restore and delete from me.can (absent: no one)', () => {
    const can = (extra: object) => ({ can: { instruct: true, review: true, comment: true, manageAgents: true, chat: [], see: { allTasks: true, agents: true, calendar: true, usage: true, videos: true, jobs: true, ideas: true, brands: true }, ...extra } })
    expect(archiveCan(can({ archive: true, delete: true }))).toEqual({ archive: true, delete: true })
    expect(archiveCan(can({ archive: true, delete: false }))).toEqual({ archive: true, delete: false })
    expect(archiveCan(can({}))).toEqual({ archive: false, delete: false })
    expect(archiveCan(null)).toEqual({ archive: false, delete: false })
  })

  it('offers Hapus on an archived card and on a done one, to those who may delete only', () => {
    const owner = { archive: true, delete: true }
    const pm = { archive: true, delete: false }
    expect(mayDelete('archived', owner)).toBe(true)
    expect(mayDelete('done', owner)).toBe(true)
    for (const status of ['triage', 'todo', 'scheduled', 'ready', 'running', 'blocked', 'review', 'unknown']) expect(mayDelete(status, owner), status).toBe(false)
    expect(mayDelete('done', pm)).toBe(false)
    expect(mayDelete('archived', pm)).toBe(false)
    expect(mayDelete('done', { archive: false, delete: false })).toBe(false)
  })

  it('moves focus after a deletion to the card after it, else the one before, else nothing', () => {
    expect(keyAfterDelete(['a', 'b', 'c'], 'b')).toBe('c')
    expect(keyAfterDelete(['a', 'b', 'c'], 'c')).toBe('b')
    expect(keyAfterDelete(['a', 'b', 'c'], 'a')).toBe('b')
    expect(keyAfterDelete(['a'], 'a')).toBeUndefined()
    expect(keyAfterDelete([], 'a')).toBeUndefined()
    expect(keyAfterDelete(['b', 'c'], 'a')).toBe('b') // not in the list (filtered out): the first one
  })

  it('words the results and the red confirmation', () => {
    expect(archiveDoneText(1)).toBe('Kartu diarsipkan. Pulihkan kapan saja dari kolom Arsip.')
    expect(archiveDoneText(3)).toBe('Kartu diarsipkan. 2 subtugas yang belum selesai ikut diarsipkan. Pulihkan kapan saja dari kolom Arsip.')
    expect(restoreDoneText(2)).toBe('Kartu dipulihkan ke papan. 1 subtugas ikut dipulihkan.')
    expect(DELETE_TITLE).toBe('Hapus kartu ini permanen?')
    expect(DELETE_GONE).toEqual(['Hasil kerja agent', 'Catatan', 'Checklist', 'Komentar tim', 'Lampiran'])
    // A done card is deleted straight from Selesai: the confirmation says it skips Arsip and cannot be restored.
    expect(deleteDescription('done')).toBe(DELETE_DONE_DESCRIPTION)
    expect(DELETE_DONE_DESCRIPTION).toContain('tanpa masuk ke kolom Arsip')
    expect(DELETE_DONE_DESCRIPTION).toContain('tidak bisa dipulihkan')
    expect(deleteDescription('archived')).toBe(DELETE_DESCRIPTION)
    expect(DELETE_DESCRIPTION).not.toContain('Arsip')
  })

  it('deletes with DELETE and ?board=, passing on the API\'s refusal', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const answer = (status: number, body: unknown) => async (url: string | URL | Request, init?: RequestInit) => { calls.push([String(url), init]); return new Response(JSON.stringify(body), { status }) }
    expect(await deleteCard('t_1', 'marketing', answer(200, { ok: true }) as typeof fetch)).toEqual({ ok: true, data: { ok: true } })
    expect(calls[0]).toEqual(['/api/tasks/t_1?board=marketing', { method: 'DELETE' }])
    expect(await deleteCard('t_1', undefined, answer(409, { error: 'Arsipkan kartu ini dulu sebelum menghapusnya.' }) as typeof fetch)).toEqual({ ok: false, status: 409, message: 'Arsipkan kartu ini dulu sebelum menghapusnya.' })
    expect(calls[1]![0]).toBe('/api/tasks/t_1')
    const offline = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch
    expect(await deleteCard('t_1', undefined, offline)).toEqual({ ok: false, message: 'API daily tidak bisa dihubungi.' })
  })
})
