// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me } from '../../../access.ts'
import { COMPACT, PHONE } from '../../../design/use-media-query.ts'
import type { CardSummary, Checklist, ChecklistItem, Member, Task, TaskBoardSnapshot, TaskDetail, TeamComment } from '../../../types.ts'
import { ARCHIVE_OPEN_KEY, type ArchivedTask } from '../archive-model.ts'
import { BoardPage } from '../BoardPage.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const see = (all: boolean) => ({ allTasks: all, agents: all, calendar: all, usage: all, videos: all, jobs: all, ideas: all, brands: false })
const OWNER: Me = { user: { id: 'u1', name: 'Raka Pratama', email: 'raka@digdaya.test', role: 'Owner', employeeId: 'e-raka', lead: null }, can: { instruct: true, review: true, comment: true, manageAgents: true, chat: [], see: see(true) }, agents: [], hermes: true }
const EMPLOYEE: Me = { user: { id: 'u2', name: 'Ayu Lestari', email: 'ayu@digdaya.test', role: 'Employee', employeeId: 'e-ayu', lead: null }, can: { instruct: false, review: false, comment: true, manageAgents: false, chat: [], see: see(false) }, agents: [], hermes: true }

// ---------- Fixtures: a board with every kind of card the drawer shows ----------

const member = (id: string, name: string, pool: Member['pool']): Member => ({ id, name, team: null, lead: null, pool, presence: 'standby', userId: null, load: 0 })
const PEOPLE: Member[] = [member('e-raka', 'Raka Pratama', 'review'), member('e-ayu', 'Ayu Lestari', 'design'), member('e-bagas', 'Bagas Nugroho', 'development')]

const TASKS: Task[] = [
  { id: 't_todo', title: 'Riset prospek FMCG', status: 'todo', board: 'default', priority: 2 },
  { id: 't_fail', title: 'Perbaiki crawler', status: 'blocked', board: 'default', priority: 3 },
  { id: 't_rej', title: 'Naskah ditolak', status: 'blocked', board: 'default' },
  { id: 't_ask', title: 'Butuh jawaban harga', status: 'blocked', board: 'default', priority: 1 },
  { id: 't_rev', title: 'Proposal Toko Maju Jaya', status: 'review', board: 'default', priority: 3, private: true },
  { id: 't_done', title: 'Laporan mingguan', status: 'done', board: 'default' },
  { id: 't_parent', title: 'Riset kompetitor', status: 'done', board: 'default' },
]
const CARDS: CardSummary[] = [
  { board: 'default', taskId: 't_rev', pic: 'e-ayu', picName: 'Ayu Lestari', group: null, next: { step: 'development', pic: null, suggested: { id: 'e-bagas', name: 'Bagas Nugroho', presence: 'standby' } }, done: 0, total: 3 },
]

const BODY = 'Susun proposal dan pitch deck 10 slide untuk Toko Maju Jaya dari catatan meeting discovery.\n\nFokus pada manfaat bagi kasir.\n\nTambahkan ringkasan biaya.'
const base = (id: string, extra: Partial<TaskDetail> = {}): TaskDetail => {
  const task = TASKS.find((item) => item.id === id)!
  return { id, title: task.title, status: task.status, priority: task.priority, skills: [], parents: [], children: [], comments: [], events: [], runs: [], body: 'Kerjakan sesuai brief.', ...extra }
}
const DETAILS: Record<string, TaskDetail> = {
  t_todo: base('t_todo', { assignee: 'claude', model: 'claude-sonnet', skills: ['research', 'web'], createdAt: '2026-12-13T03:00:00.000Z', createdBy: 'Raka Pratama', events: [{ kind: 'created', detail: 'Raka Pratama', createdAt: '2026-12-13T03:00:00.000Z' }], runs: [{ id: 'run_1', profile: 'claude', status: 'finished', outcome: 'completed', summary: 'Selesai.', startedAt: '2026-12-13T04:00:00.000Z' }], comments: [{ author: 'claude', body: 'Catatan **agent** pertama' }] }),
  t_fail: base('t_fail', { lastError: 'TimeoutError: crawler berhenti setelah 30 detik', comments: [{ author: 'naya', body: 'BLOCKED: [Ditolak oleh Raka] bukan untuk yang ini' }] }),
  t_rej: base('t_rej', { comments: [{ author: 'naya', body: 'BLOCKED: [Ditolak oleh Raka Pratama] kurang data harga' }] }),
  t_ask: base('t_ask', { comments: [{ author: 'agent', body: 'BLOCKED: Perlu keputusan harga paket' }] }),
  t_rev: base('t_rev', { body: BODY, result: '## Hasil\n\nRingkasan proposal.', parents: ['t_parent', 't_missing'], children: [] }),
  t_done: base('t_done', { result: 'Selesai.' }),
  t_parent: base('t_parent', { title: 'Riset kompetitor', body: 'Bandingkan tiga aplikasi.' }),
}
const item = (id: string, title: string, status: ChecklistItem['status'], pic: string | null, extra: Partial<ChecklistItem> = {}): ChecklistItem =>
  ({ id, title, agent: null, sourceTaskId: null, picEmployeeId: pic, status, note: null, version: 1, decidedAt: null, handedAt: null, updatedAt: '2026-12-14T03:00:00.000Z', ...extra })
const NEXT: Checklist['next'] = { step: 'development', pic: null, suggested: { id: 'e-bagas', name: 'Bagas Nugroho', presence: 'standby' } }
const CHECKLISTS: Record<string, Checklist> = {
  t_rev: { status: 'review', pic: 'e-ayu', pool: 'review', group: null, next: NEXT, continuesFrom: null, continuedTo: null, continuedStep: null,
    items: [item('i1', 'Slide ringkasan', 'in_progress', 'e-ayu'), item('i2', 'Tabel harga', 'in_progress', 'e-raka', { sourceTaskId: 't_parent' }), item('i3', 'Naskah penutup', 'done', 'e-ayu', { note: 'Sudah rapi', decidedAt: '2026-12-14T05:00:00.000Z' })] },
  t_done: { status: 'done', pic: 'e-raka', pool: 'review', group: null, next: NEXT, continuesFrom: null, continuedTo: null, continuedStep: null, items: [item('d1', 'Item selesai', 'done', 'e-raka')] },
}
const TEAM_COMMENTS: Record<string, TeamComment[]> = { t_rev: [{ id: 'c1', author: 'Dimas Saputra', body: 'Tolong cek harga di slide 3', createdAt: '2026-12-14T06:00:00.000Z' }] }

// ---------- Harness ----------

interface Post { path: string; body: Record<string, unknown> }
let root: Root | undefined
let posts: Post[] = []
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.replaceChildren(); posts = []; localStorage.clear() })

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

/**
 * `answer`: a test's own reply for a request (Arsip's list, a refusal), before the defaults below.
 * `hold`: a promise that keeps a request on its way until the test settles it (a loading state).
 */
async function mount(me: Me, { phone = false, tablet = false, answer, hold }: {
  phone?: boolean
  tablet?: boolean
  answer?: (path: string, init?: RequestInit) => Response | undefined
  hold?: (path: string, init?: RequestInit) => Promise<void> | undefined
} = {}) {
  const snapshot: TaskBoardSnapshot = { tasks: { availability: 'available', data: TASKS }, boards: [{ slug: 'default', name: 'Default', current: true, total: TASKS.length }], fetchedAt: '2026-12-15T03:00:00.000Z' }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.split('/naya/')[1]?.split('?')[0] ?? ''
    const waiting = hold?.(path, init)
    if (waiting) await waiting
    const own = answer?.(path, init)
    if (own) return own
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>
      posts.push({ path, body })
      return json(/\/checklist\/[^/]+$/.test(path) ? { outcome: 'wait' } : { ok: true })
    }
    if (path === 'tasks') return json(snapshot)
    if (path === 'cards') return json(CARDS)
    if (path === 'people') return json(PEOPLE)
    if (path === 'office') return json({ stations: [] })
    if (path === 'brands') return json({ brands: [], canEdit: false })
    const match = /^tasks\/([^/]+)(?:\/(.+))?$/.exec(path)
    if (match) {
      const [, id, rest] = match
      if (!rest) return DETAILS[id!] ? json({ task: { availability: 'available', data: DETAILS[id!] }, fetchedAt: '2026-12-15T03:00:00.000Z' }) : json({ error: 'Task tidak dikenal.' }, 404)
      if (rest === 'checklist') return CHECKLISTS[id!] ? json(CHECKLISTS[id!]) : json({ status: 'working', pic: null, pool: 'review', group: null, next: null, continuesFrom: null, continuedTo: null, continuedStep: null, items: [] })
      if (rest === 'team-comments') return json(TEAM_COMMENTS[id!] ?? [])
      if (rest === 'attachments') return json({ attachments: [] })
      return json({ error: 'Belum ada hasil.' }, 404)
    }
    return json({})
  }))
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === PHONE ? phone : query === COMPACT ? phone || tablet : false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }))
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root!.render(<MeContext.Provider value={me}><BoardPage/></MeContext.Provider>) })
  await settle()
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)) })
const cardOf = (title: string) => [...document.querySelectorAll<HTMLButtonElement>('.ny-card')].find((node) => node.querySelector('.ny-card-title')?.textContent === title)!
const drawer = () => document.querySelector<HTMLElement>('[role="dialog"][data-variant="sheet"]')
const text = () => drawer()?.textContent ?? ''
const buttonIn = (scope: ParentNode, label: string | RegExp) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => (typeof label === 'string' ? node.textContent?.trim() === label : label.test(node.textContent?.trim() ?? '')))
const click = async (element: Element | undefined) => { expect(element).toBeDefined(); await act(async () => { (element as HTMLElement).click() }); await settle() }

async function openCard(title: string) {
  const card = cardOf(title)
  expect(card, title).toBeDefined()
  await act(async () => { card.focus() })
  await click(card)
  expect(drawer(), title).not.toBeNull()
  return card
}
const type = async (field: HTMLTextAreaElement | HTMLInputElement, value: string) => {
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!
    setValue.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Radix defers an outside press to the click that follows it (on the overlay, in a real browser too). */
const clickBackdrop = async () => {
  const overlay = document.querySelector('.ny-dialog-overlay')!
  await act(async () => { overlay.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); overlay.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}
const headings = (scope: ParentNode) => [...scope.querySelectorAll('h3')].map((node) => node.textContent?.trim())

describe('TaskDetailDrawer: the shell', () => {
  it('is a right slide-over (the sheet variant), not a centred popup, with a sticky header', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const sheet = drawer()!
    expect(sheet.getAttribute('data-variant')).toBe('sheet')
    expect(sheet.getAttribute('aria-modal')).toBe('true')
    expect(sheet.getAttribute('aria-labelledby')).toBeTruthy()
    expect(document.querySelector('[data-variant="center"]')).toBeNull()
    // Header: breadcrumb {board} / #{id}, "Privat", close, and the full title; no card-level "Tolak Kartu" action.
    const head = sheet.querySelector('.ny-modal-head')!
    expect(head.querySelector('.ny-crumb')?.textContent).toBe('default / #t_rev')
    expect(head.textContent).toContain('Privat')
    expect(buttonIn(head, 'Tolak Kartu')).toBeUndefined()
    expect(head.querySelector('[aria-label="Tutup detail Proposal Toko Maju Jaya"]')).not.toBeNull()
    expect(head.querySelector('.ny-modal-title')?.textContent).toBe('Proposal Toko Maju Jaya')
    // The two columns of a desktop: the work, then the property rail.
    expect(sheet.querySelector('.ny-drawer-main')).not.toBeNull()
    expect(sheet.querySelector('aside.ny-drawer-rail')?.getAttribute('aria-label')).toBe('Properti kartu')
    // The legacy dialog is gone from the board.
    expect(document.querySelector('.task-detail')).toBeNull()
  })

  it('shows no "Privat" badge on a card that is not private', async () => {
    await mount(OWNER)
    await openCard('Riset prospek FMCG')
    expect(drawer()!.querySelector('.ny-modal-head')!.textContent).not.toContain('Privat')
  })

  it('puts the checklist and result first and folds the instruction for a review card; the instruction first otherwise', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const main = drawer()!.querySelector('.ny-drawer-main')!
    expect(headings(main).slice(0, 3)).toEqual(['Checklist Tim', 'Hasil Kerja', 'Instruksi Awal'])
    const folded = main.querySelector('.ny-instruction')!
    expect(folded.hasAttribute('data-folded')).toBe(true)
    const more = buttonIn(main, 'Tampilkan semua')!
    expect(more.getAttribute('aria-expanded')).toBe('false')
    await click(more)
    expect(main.querySelector('.ny-instruction')!.hasAttribute('data-folded')).toBe(false)
    expect(buttonIn(main, 'Ringkas')).toBeDefined()
    await act(async () => { drawer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await settle()

    await openCard('Riset prospek FMCG')
    expect(headings(drawer()!.querySelector('.ny-drawer-main')!)[0]).toBe('Instruksi Awal')
    expect(drawer()!.querySelector('.ny-instruction')!.hasAttribute('data-folded')).toBe(false)
    expect(buttonIn(drawer()!, 'Tampilkan semua')).toBeUndefined()
  })

  it('orders the rail: Status, PIC, Langkah Berikutnya, Ringkasan, Kartu Terkait, then the closed "Info Agent & Waktu"', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const rail = drawer()!.querySelector('.ny-drawer-rail')!
    expect(headings(rail).filter((name) => name !== 'Info Agent & Waktu')).toEqual(['Status', 'PIC', 'Langkah Berikutnya', 'Ringkasan', 'Kartu Terkait'])
    const accordion = buttonIn(rail, 'Info Agent & Waktu')!
    expect(accordion.getAttribute('aria-expanded')).toBe('false')
    expect(rail.querySelector('.ny-accordion-panel')?.hasAttribute('hidden')).toBe(true)
    await click(accordion)
    expect(accordion.getAttribute('aria-expanded')).toBe('true')
    // Status is read-only: no select, with the explanation (tooltip text, also available as plain text).
    expect(rail.textContent).toContain('Status berpindah otomatis mengikuti progres AI dan keputusan review.')
    expect(rail.querySelector('#ny-rail-status')?.closest('section')?.querySelector('select, [role="combobox"]')).toBeNull()
  })

  it('summarises the card: priority dot in the same colour level as the card line, board, group, visibility', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const summary = drawer()!.querySelector('#ny-rail-summary')!.closest('section')!
    expect(summary.querySelector('.ny-prio-dot')?.getAttribute('data-level')).toBe('high')
    expect(summary.textContent).toContain('Prioritas Tinggi (P3)')
    expect(summary.textContent).toContain('default')
    expect(summary.textContent).toContain('Tidak ada')
    expect(summary.textContent).toContain('Privat')
    expect(drawer()!.querySelector('.ny-rail')!.textContent).toContain('Ayu Lestari')
  })

  it('lists related cards and opens one under the same panel', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const sheet = drawer()!
    const related = sheet.querySelector('#ny-rail-related')!.closest('section')!
    expect(related.textContent).toContain('Memakai hasil dari')
    expect(related.textContent).toContain('#t_missing') // not on the board: shown by its id
    await click(buttonIn(related, 'Riset kompetitor'))
    expect(drawer()).toBe(sheet) // the same panel, not reopened
    expect(sheet.querySelector('.ny-modal-title')?.textContent).toBe('Riset kompetitor')
    expect(sheet.querySelector('.ny-crumb')?.textContent).toBe('default / #t_parent')
    expect(text()).toContain('Bandingkan tiga aplikasi.')
    expect(text()).not.toContain('Slide ringkasan') // the previous card's checklist items are gone
  })
  it('opens a checklist item\'s own sub-card, then goes back to the card it came from', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const sheet = drawer()!
    const rows = [...sheet.querySelectorAll('.ny-item')]
    expect(buttonIn(rows[0]!, 'Buka detail')).toBeUndefined() // no sub-card of its own
    const open = buttonIn(rows[1]!, 'Buka detail')!
    expect(open.getAttribute('aria-label')).toBe('Buka detail Tabel harga')
    expect(sheet.querySelector('.ny-back')).toBeNull()
    await click(open)
    expect(drawer()).toBe(sheet)
    expect(sheet.querySelector('.ny-modal-title')?.textContent).toBe('Riset kompetitor')
    expect(text()).toContain('Bandingkan tiga aplikasi.')
    const back = sheet.querySelector<HTMLButtonElement>('.ny-back')!
    expect(back.textContent).toBe('Kembali ke Proposal Toko Maju Jaya')
    await click(back)
    expect(sheet.querySelector('.ny-modal-title')?.textContent).toBe('Proposal Toko Maju Jaya')
    expect(sheet.querySelector('.ny-back')).toBeNull()
    expect(text()).toContain('Tabel harga')
  })
})

describe('TaskDetailDrawer: blocked cards (G-03, G-04)', () => {
  it('says "Agent gagal · Perlu tindakan" with the error in monospace when there is a lastError', async () => {
    await mount(OWNER)
    await openCard('Perbaiki crawler')
    const banner = drawer()!.querySelector('.ny-blocked')!
    expect(banner.getAttribute('data-kind')).toBe('failed')
    expect(banner.querySelector('h3')?.textContent).toBe('Agent gagal · Perlu tindakan')
    expect(banner.querySelector('pre.ny-blocked-error')?.textContent).toBe('TimeoutError: crawler berhenti setelah 30 detik')
    expect(banner.querySelector('svg')).not.toBeNull() // an icon too, not colour alone
  })

  it('says "Ditolak · Perlu arahan" when a person rejected it and there is no lastError', async () => {
    await mount(OWNER)
    await openCard('Naskah ditolak')
    const banner = drawer()!.querySelector('.ny-blocked')!
    expect(banner.getAttribute('data-kind')).toBe('rejected')
    expect(banner.querySelector('h3')?.textContent).toBe('Ditolak · Perlu arahan')
    expect(banner.querySelector('pre')).toBeNull()
    expect(banner.textContent).toContain('kurang data harga')
  })

  it('says "Butuh jawaban Anda" otherwise', async () => {
    await mount(OWNER)
    await openCard('Butuh jawaban harga')
    const banner = drawer()!.querySelector('.ny-blocked')!
    expect(banner.getAttribute('data-kind')).toBe('needs-answer')
    expect(banner.querySelector('h3')?.textContent).toBe('Butuh jawaban Anda')
    expect(banner.textContent).toContain('Perlu keputusan harga paket')
  })

  it('lets a reviewer answer and continue (the answer is optional), and posts the retry', async () => {
    await mount(OWNER)
    await openCard('Butuh jawaban harga')
    const banner = drawer()!.querySelector('.ny-blocked')!
    expect(buttonIn(banner, 'Lanjutkan tanpa jawaban')).toBeDefined()
    await type(banner.querySelector('textarea')!, 'Paket Rp 99.000')
    await click(buttonIn(banner, 'Jawab & Lanjutkan'))
    expect(posts).toEqual([{ path: 'tasks/t_ask/retry', body: { note: 'Paket Rp 99.000', board: 'default' } }])
    expect(drawer()!.textContent).toContain('Tugas dikembalikan ke antrean. Agent akan mengerjakannya lagi.')
  })

  it('sends "Lanjutkan tanpa jawaban" without a note', async () => {
    await mount(OWNER)
    await openCard('Perbaiki crawler')
    await click(buttonIn(drawer()!, 'Lanjutkan tanpa jawaban'))
    expect(posts).toEqual([{ path: 'tasks/t_fail/retry', body: { board: 'default' } }])
  })

  it('shows an Employee without review rights no form, only "Menunggu arahan PM/Admin" (G-04)', async () => {
    await mount(EMPLOYEE)
    for (const title of ['Perbaiki crawler', 'Naskah ditolak', 'Butuh jawaban harga']) {
      await openCard(title)
      const banner = drawer()!.querySelector('.ny-blocked')!
      expect(banner.textContent, title).toContain('Menunggu arahan PM/Admin')
      expect(banner.querySelector('form, textarea, button'), title).toBeNull()
      expect(buttonIn(drawer()!, /Lanjutkan tanpa jawaban|Jawab & Lanjutkan/), title).toBeUndefined()
      await act(async () => { drawer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      await settle()
    }
    expect(posts).toEqual([])
  })
})

describe('TaskDetailDrawer: the checklist decides per item (G-18)', () => {
  it('has a decision per item and never an "approve all"', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const checklist = drawer()!.querySelector('.ny-checklist')!
    const rows = [...checklist.querySelectorAll('.ny-item')]
    expect(rows).toHaveLength(3)
    expect(checklist.textContent).toContain('1/3') // one of three done
    expect(drawer()!.textContent).not.toMatch(/setujui semua|approve all|approve semua/i)
    for (const [index, labels] of [[0, ['Selesai', 'Feedback', 'Ditolak']], [1, ['Selesai', 'Feedback', 'Ditolak']], [2, ['Batalkan keputusan']]] as const) {
      const actions = [...rows[index]!.querySelectorAll('.ny-item-actions button')].map((button) => button.textContent?.trim())
      expect(actions).toEqual(labels)
    }
    expect(rows[0]!.textContent).toContain('Menunggu keputusan')
    expect(rows[2]!.textContent).toContain('Sudah rapi')
  })

  it('marks one item Selesai with a single request for that item', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const row = drawer()!.querySelector('.ny-item')!
    await click(buttonIn(row, 'Selesai'))
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i1', body: { status: 'done', board: 'default' } }])
    expect(drawer()!.textContent).toContain('Keputusan tersimpan.')
  })

  it('requires a note for Feedback and for Ditolak, inline, with a way to cancel', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const row = drawer()!.querySelector('.ny-item')!
    await click(buttonIn(row, 'Feedback'))
    expect(buttonIn(row, 'Feedback')!.getAttribute('aria-pressed')).toBe('true')
    expect(row.querySelector('label')?.textContent).toBe('Apa yang perlu diperbaiki? (wajib)')
    const save = buttonIn(row, 'Simpan')!
    expect(save.disabled).toBe(true) // no note, no save
    await click(save)
    expect(posts).toEqual([])
    await type(row.querySelector('textarea')!, 'Angka di slide 3 salah')
    expect(buttonIn(row, 'Simpan')!.disabled).toBe(false)
    await click(buttonIn(row, 'Simpan'))
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i1', body: { status: 'feedback', note: 'Angka di slide 3 salah', board: 'default' } }])

    // Ditolak asks for the reason; "Batal" closes the form without sending.
    posts = []
    await click(buttonIn(row, 'Ditolak'))
    expect(row.querySelector('label')?.textContent).toBe('Alasan penolakan (wajib)')
    await click(buttonIn(row, 'Batal'))
    expect(row.querySelector('textarea')).toBeNull()
    expect(posts).toEqual([])
  })

  it('takes a decision back with "Batalkan keputusan"', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const decided = drawer()!.querySelectorAll('.ny-item')[2]!
    await click(buttonIn(decided, 'Batalkan keputusan'))
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i3', body: { status: 'in_progress', board: 'default' } }])
  })

  it('lets an Employee decide only the items that are theirs; others stay read-only', async () => {
    await mount(EMPLOYEE)
    await openCard('Proposal Toko Maju Jaya')
    const rows = [...drawer()!.querySelectorAll('.ny-item')]
    expect(rows[0]!.querySelector('.ny-item-actions')).not.toBeNull() // PIC Ayu: hers
    expect(rows[1]!.querySelector('.ny-item-actions')).toBeNull() // PIC Raka: not hers
    expect(rows[1]!.textContent).toContain('PIC: Raka Pratama')
  })

  it('shows "0/8 selesai"-style progress while nothing is done, and the all-done line when it is', async () => {
    await mount(OWNER)
    await openCard('Laporan mingguan')
    expect(drawer()!.querySelector('.ny-checklist')!.textContent).toContain('1/1 · Semua item selesai')
  })
})

describe('TaskDetailDrawer: activity tabs', () => {
  it('opens on Komentar Tim with the banner that the agent does not read it', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const tabs = [...drawer()!.querySelectorAll('[role="tab"]')]
    expect(tabs.map((tab) => tab.textContent?.replace(/\d+$/, '').trim())).toEqual(['Komentar Tim', 'Catatan Agent', 'Riwayat'])
    expect(drawer()!.querySelector('[role="tablist"]')).not.toBeNull()
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true')
    const panel = drawer()!.querySelector('[role="tabpanel"]')!
    expect(panel.textContent).toContain('Khusus manusia · Agent AI tidak membaca komentar ini')
    expect(panel.textContent).toContain('Tolong cek harga di slide 3')
  })

  it('sends a team comment', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const panel = drawer()!.querySelector('[role="tabpanel"]')!
    expect(buttonIn(panel, 'Kirim komentar')!.disabled).toBe(true)
    await type(panel.querySelector('textarea')!, 'Siap, saya cek')
    await click(buttonIn(panel, 'Kirim komentar'))
    expect(posts).toEqual([{ path: 'tasks/t_rev/team-comments', body: { note: 'Siap, saya cek', board: 'default' } }])
    expect(drawer()!.textContent).toContain('Komentar terkirim ke tim.')
  })

  it('shows the agent notes and the history (events and runs) in their tabs', async () => {
    await mount(OWNER)
    await openCard('Riset prospek FMCG')
    const tab = (name: string) => [...drawer()!.querySelectorAll<HTMLElement>('[role="tab"]')].find((node) => node.textContent?.startsWith(name))!
    await act(async () => { tab('Catatan Agent').focus() })
    expect(tab('Catatan Agent').getAttribute('aria-selected')).toBe('true')
    expect(drawer()!.querySelector('[role="tabpanel"][data-state="active"]')!.textContent).toContain('Catatan agent pertama')
    await act(async () => { tab('Riwayat').focus() })
    const history = drawer()!.querySelector('[role="tabpanel"][data-state="active"]')!.textContent!
    expect(history).toContain('Kartu dibuat')
    expect(history).toContain('Pengerjaan agent')
    expect(history).toContain('Selesai.')
  })

  it('lets an Employee read and write team comments (can.comment) but not review', async () => {
    await mount(EMPLOYEE)
    await openCard('Proposal Toko Maju Jaya')
    expect(drawer()!.querySelector('[role="tabpanel"] textarea')).not.toBeNull()
  })
})

describe('TaskDetailDrawer: focus comes back to the card', () => {
  const closedAndFocused = async (card: HTMLElement) => {
    await settle()
    expect(drawer()).toBeNull()
    expect(document.activeElement).toBe(card)
  }

  it('after Escape', async () => {
    await mount(OWNER)
    const card = await openCard('Riset prospek FMCG')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Tutup detail Riset prospek FMCG') // first focus: the close button
    await act(async () => { drawer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await closedAndFocused(card)
  })

  it('after the X', async () => {
    await mount(OWNER)
    const card = await openCard('Perbaiki crawler')
    await click(drawer()!.querySelector('[aria-label="Tutup detail Perbaiki crawler"]')!)
    await closedAndFocused(card)
  })

  it('after a click on the backdrop', async () => {
    await mount(OWNER)
    const card = await openCard('Laporan mingguan')
    await clickBackdrop()
    await closedAndFocused(card)
  })

  it('on the card that opened the drawer, even after moving to a related card', async () => {
    await mount(OWNER)
    const card = await openCard('Proposal Toko Maju Jaya')
    await click(buttonIn(drawer()!.querySelector('#ny-rail-related')!.closest('section')!, 'Riset kompetitor'))
    await act(async () => { drawer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await closedAndFocused(card)
  })

  it('ignores a click on the backdrop while a comment is half written, but not Escape', async () => {
    await mount(OWNER)
    const card = await openCard('Proposal Toko Maju Jaya')
    await type(drawer()!.querySelector<HTMLTextAreaElement>('[role="tabpanel"] textarea')!, 'Belum selesai ditulis')
    await clickBackdrop()
    await settle()
    expect(drawer()).not.toBeNull()
    await act(async () => { drawer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await closedAndFocused(card)
  })
})

describe('TaskDetailDrawer: roles in the rail', () => {
  it('gives a reviewer "Ganti PIC" and the team plan; an Employee sees them read-only', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    const rail = drawer()!.querySelector('.ny-drawer-rail')!
    const labels = [...rail.querySelectorAll('[role="combobox"]')].map((node) => node.getAttribute('aria-label'))
    expect(labels).toEqual(['Ganti PIC', 'Setelah review', 'Developer'])
    act(() => root!.unmount()); root = undefined
    document.body.replaceChildren()

    await mount(EMPLOYEE)
    await openCard('Proposal Toko Maju Jaya')
    const employeeRail = drawer()!.querySelector('.ny-drawer-rail')!
    expect(employeeRail.querySelector('[role="combobox"]')).toBeNull()
    expect(employeeRail.textContent).toContain('Dilanjutkan oleh Developer')
    expect(employeeRail.textContent).toContain('Ayu Lestari')
  })

  it('offers "Lanjutkan ke Designer/Developer" on a done card and posts the choice', async () => {
    await mount(OWNER)
    await openCard('Laporan mingguan')
    const rail = drawer()!.querySelector('.ny-drawer-rail')!
    expect(buttonIn(rail, 'Lanjutkan ke Designer')).toBeDefined()
    await click(buttonIn(rail, 'Lanjutkan ke Designer'))
    await click(buttonIn(rail, 'Buat kartu untuk Designer'))
    expect(posts).toEqual([{ path: 'tasks/t_done/continue', body: { step: 'design', board: 'default' } }])
  })

  it('does not offer to continue a card that is still in review', async () => {
    await mount(OWNER)
    await openCard('Proposal Toko Maju Jaya')
    expect(buttonIn(drawer()!, 'Lanjutkan ke Designer')).toBeUndefined()
  })
})

describe('TaskDetailDrawer: below 1024px (tablet and phone)', () => {
  for (const viewport of ['tablet', 'phone'] as const) {
    it(`${viewport}: one column with a summary bar (Ganti PIC included) and a closed "Properti, Kartu Terkait & Info Agent" accordion before the main content`, async () => {
      await mount(OWNER, { [viewport]: true })
      await openCard('Proposal Toko Maju Jaya')
      const sheet = drawer()!
      expect(sheet.querySelector('.ny-drawer-rail')).toBeNull() // no side rail below 1024px
      const compact = sheet.querySelector('.ny-drawer-compact')!
      const [first, second, third] = [...compact.children]
      expect(first!.classList.contains('ny-summary-bar')).toBe(true)
      expect(first!.textContent).toContain('Menunggu review')
      expect(first!.textContent).toContain('Ayu Lestari')
      expect(first!.textContent).toContain('Prioritas Tinggi (P3)')
      expect(first!.querySelector('.ny-select-trigger[aria-label="Ganti PIC"]')).not.toBeNull()
      expect(second!.classList.contains('ny-compact-props')).toBe(true)
      const trigger = second!.querySelector('.ny-accordion-trigger')!
      expect(trigger.textContent).toBe('Properti, Kartu Terkait & Info Agent')
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
      expect(second!.querySelector(':scope > .ny-accordion-panel')?.hasAttribute('hidden')).toBe(true)
      // "Ganti PIC" only once: the rail inside the accordion leaves it to the summary bar.
      expect(sheet.querySelectorAll('.ny-select-trigger[aria-label="Ganti PIC"]')).toHaveLength(1)
      expect(third!.classList.contains('ny-drawer-main')).toBe(true)
    })
  }

  it('has no "Ganti PIC" in the summary bar for an Employee', async () => {
    await mount(EMPLOYEE, { phone: true })
    await openCard('Proposal Toko Maju Jaya')
    expect(drawer()!.querySelector('.ny-summary-bar .ny-select-trigger')).toBeNull()
  })
})

// What the real bridge sends that the old mock did not (parity audit): the approval sentence in `result` once a
// card is done, the agent's work in its latest comment, and event payloads as JSON text.
describe('TaskDetailDrawer: against the real bridge (audit)', () => {
  const DOC = '## Laporan mingguan\n\nTiga proyek **on track**, satu berisiko.'
  const swap = (id: string, detail: TaskDetail) => { const before = DETAILS[id]!; DETAILS[id] = detail; return () => { DETAILS[id] = before } }
  const resultSection = () => drawer()!.querySelector<HTMLElement>('section[aria-labelledby="ny-result-title"]')

  it('keeps the agent\'s work under Hasil Kerja after approval, not "Disetujui oleh …" (Temuan #2)', async () => {
    const restore = swap('t_done', base('t_done', {
      result: 'Disetujui oleh Raka Pratama (Owner): Semua 1 item checklist Selesai.',
      comments: [{ author: 'naya-2c', body: DOC }, { author: 'Raka Pratama (Owner)', body: 'Oke, terima kasih.' }],
    }))
    try {
      await mount(OWNER)
      await openCard('Laporan mingguan')
      const section = resultSection()!
      expect(section.querySelector('h3')?.textContent).toBe('Hasil Kerja')
      expect(section.textContent).toContain('Tiga proyek on track, satu berisiko.')
      expect(section.querySelector('strong')?.textContent).toBe('on track')
      expect(section.textContent).not.toContain('Disetujui oleh')
      expect(section.textContent).not.toContain('Pratinjau dipotong')
    } finally { restore() }
  })

  it('says when the work shown is cut at 4,000 characters, and hides an approval with no work behind it', async () => {
    const restore = swap('t_done', base('t_done', { result: 'Disetujui oleh Raka Pratama (Owner)', comments: [{ author: 'naya-2c', body: `## Panjang\n\n${'a'.repeat(4_000)}`.slice(0, 4_000) }] }))
    try {
      await mount(OWNER)
      await openCard('Laporan mingguan')
      expect(resultSection()?.textContent).toContain('Pratinjau dipotong di 4.000 karakter. Unduh hasil untuk versi lengkap.')
    } finally { restore() }
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()

    const again = swap('t_done', base('t_done', { result: 'Disetujui oleh Raka Pratama (Owner): Semua 1 item checklist Selesai.', comments: [{ author: 'Raka Pratama (Owner)', body: 'Catatan' }] }))
    try {
      await mount(OWNER)
      await openCard('Laporan mingguan')
      expect(resultSection()).toBeNull()
      expect(text()).not.toContain('Disetujui oleh')
    } finally { again() }
  })

  it('reads JSON event payloads in Riwayat instead of showing them raw (Temuan #3)', async () => {
    const reason = `Butuh akses API ${'x'.repeat(500)}`
    const restore = swap('t_todo', base('t_todo', {
      events: [
        { kind: 'created', detail: 'Raka Pratama', createdAt: '2026-12-13T03:00:00.000Z' },
        { kind: 'claimed', detail: '{"profile":"claude"}', createdAt: '2026-12-13T03:01:00.000Z' },
        { kind: 'handoff', detail: '{"status":"review","summary":"Draf siap"}' },
        { kind: 'blocked', detail: JSON.stringify({ reason, run_id: 7 }).slice(0, 400) },
      ],
    }))
    try {
      await mount(OWNER)
      await openCard('Riset prospek FMCG')
      const tab = [...drawer()!.querySelectorAll<HTMLElement>('[role="tab"]')].find((node) => node.textContent?.startsWith('Riwayat'))!
      await act(async () => { tab.focus() })
      const details = [...drawer()!.querySelectorAll('[role="tabpanel"][data-state="active"] .ny-history-detail')].map((node) => node.textContent ?? '')
      expect(details[0]).toBe('Raka Pratama')
      expect(details[1]).not.toMatch(/[{}"]|profile/)
      expect(details[1]!.length).toBeGreaterThan(0)
      expect(details[2]).toBe('Status: Menunggu review · Ringkasan: Draf siap')
      expect(details[3]).toMatch(/^Alasan: Butuh akses API x+…$/)
      for (const detail of details) expect(detail).not.toContain('{')
    } finally { restore() }
  })
})

describe('TaskDetailDrawer: Arsipkan, Pulihkan, Hapus', () => {
  // The API's flags for these (GET /api/me): Arsipkan/Pulihkan for Owner, Admin, PM; Hapus for Owner, Admin.
  const withArchive = (me: Me, archive: boolean, remove: boolean): Me => {
    const can = { ...me.can, archive, delete: remove }
    return { ...me, can }
  }
  const ADMIN = withArchive(OWNER, true, true)
  const PM = withArchive({ ...OWNER, user: { ...OWNER.user, role: 'PM' } }, true, false)
  const STAFF_EMPLOYEE = withArchive(EMPLOYEE, false, false)

  const OLD: ArchivedTask = { id: 't_old', title: 'Riset harga lama', status: 'archived', board: 'default', archivedAt: '2026-12-14T03:00:00.000Z', archivedBy: 'Raka Pratama', archivedFrom: 'done' }
  const OLD_DETAIL: TaskDetail = { id: 't_old', title: OLD.title, status: 'archived', skills: [], parents: [], children: [], comments: [], runs: [], body: 'Arsip riset lama.', events: [{ kind: 'archived', detail: '', createdAt: OLD.archivedAt }] }
  const OLD_CHECKLIST: Checklist = { status: 'archived', pic: 'e-raka', pool: 'review', group: null, next: null, continuesFrom: null, continuedTo: null, continuedStep: null, items: [item('o1', 'Tabel harga', 'done', 'e-raka')] }
  let archive: ArchivedTask[] = []
  let deletes: string[] = []
  afterEach(() => { archive = []; deletes = [] })

  /** Arsip's list and the archived card's reads; `refuse` answers that request with a 409. */
  const archiveAnswers = (refuse?: { path: string; error: string }) => (path: string, init?: RequestInit) => {
    if (refuse && path === refuse.path) {
      if (init?.method === 'POST') posts.push({ path, body: JSON.parse(String(init.body ?? '{}')) as Record<string, unknown> })
      return json({ error: refuse.error }, 409)
    }
    if (path === 'tasks/archived') return json({ tasks: { availability: 'available', data: archive }, fetchedAt: '2026-12-15T03:00:00.000Z' })
    // A done card deleted from Selesai leaves the board's list too.
    if (path === 'tasks' && deletes.length) {
      const left = TASKS.filter((task) => !deletes.includes(`tasks/${task.id}`))
      return json({ tasks: { availability: 'available', data: left }, boards: [{ slug: 'default', name: 'Default', current: true, total: left.length }], fetchedAt: '2026-12-15T03:05:00.000Z' })
    }
    if (init?.method === 'DELETE') {
      deletes.push(path)
      archive = archive.filter((card) => `tasks/${card.id}` !== path)
      return json({ ok: true })
    }
    if (path === 'tasks/t_old') return json({ task: { availability: 'available', data: OLD_DETAIL }, fetchedAt: '2026-12-15T03:00:00.000Z' })
    if (path === 'tasks/t_old/checklist') return json(OLD_CHECKLIST)
    return undefined
  }
  const confirmDialog = (title: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((node) => node.textContent?.includes(title))
  // The red Hapus confirmation: a short title, the card itself (status + title) in the body.
  const deleteDialog = (card: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"].ny-confirm')]
    .find((node) => node.querySelector('.ny-modal-title')?.textContent === 'Hapus kartu ini permanen?' && node.querySelector('.ny-confirm-card-title')?.textContent === card)
  const openArchived = async (me: Me, refuse?: { path: string; error: string }) => {
    archive = [OLD]
    localStorage.setItem(ARCHIVE_OPEN_KEY, '1')
    await mount(me, { answer: archiveAnswers(refuse) })
    return openCard('Riset harga lama')
  }

  it('archives a card on the board straight away (Selesai included) and says so', async () => {
    await mount(ADMIN, { answer: archiveAnswers() })
    await openCard('Laporan mingguan')
    const button = drawer()!.querySelector<HTMLButtonElement>('.ny-archive-card')!
    expect(button.getAttribute('aria-label')).toBe('Arsipkan kartu')
    expect(button.textContent?.trim()).toBe('Arsipkan')
    await click(button)
    expect(posts).toEqual([{ path: 'tasks/t_done/archive', body: { board: 'default' } }])
    expect(text()).toContain('Kartu diarsipkan. Pulihkan kapan saja dari kolom Arsip.')
  })

  it('asks first for a card in review; Batal sends nothing', async () => {
    await mount(ADMIN, { answer: archiveAnswers() })
    await openCard('Proposal Toko Maju Jaya')
    await click(drawer()!.querySelector('.ny-archive-card')!)
    const dialog = confirmDialog('Arsipkan kartu yang sedang direview?')!
    expect(dialog.getAttribute('data-variant')).toBe('center')
    expect(dialog.textContent).toContain('Item checklist yang belum diputuskan berhenti menunggu PIC.')
    await click(buttonIn(dialog, 'Batal'))
    expect(posts).toEqual([])
    await click(drawer()!.querySelector('.ny-archive-card')!)
    await click(buttonIn(confirmDialog('Arsipkan kartu yang sedang direview?')!, 'Arsipkan'))
    expect(posts).toEqual([{ path: 'tasks/t_rev/archive', body: { board: 'default' } }])
    expect(confirmDialog('Arsipkan kartu yang sedang direview?')).toBeUndefined()
  })

  it('says why the API refused (409) and leaves the card where it was', async () => {
    const error = 'Tunggu proses agent selesai sebelum mengarsipkan kartu ini.'
    await mount(ADMIN, { answer: archiveAnswers({ path: 'tasks/t_todo/archive', error }) })
    await openCard('Riset prospek FMCG')
    const button = drawer()!.querySelector<HTMLButtonElement>('.ny-archive-card')!
    await click(button)
    expect(drawer()!.querySelector('.ny-form-error[role="alert"]')?.textContent).toBe(error)
    expect(button.disabled).toBe(false)
    expect(drawer()!.querySelector('.ny-restore-card')).toBeNull()
  })

  it('shows an archived card read only, with Pulihkan and Hapus, and restores it', async () => {
    await openArchived(ADMIN)
    const sheet = drawer()!
    expect(sheet.querySelector('.ny-archived-note')?.textContent).toBe('Kartu ini diarsipkan dan hanya bisa dibaca. Pulihkan untuk mengubahnya lagi.')
    expect(sheet.querySelector('.ny-archive-card')).toBeNull()
    expect(sheet.querySelector('.ny-reject-card')).toBeNull()
    expect(buttonIn(sheet, 'Ganti PIC')).toBeUndefined()
    expect(sheet.querySelector('textarea')).toBeNull() // no team comment form
    expect(sheet.querySelector('.ny-delete-card')?.getAttribute('aria-label')).toBe('Hapus kartu permanen')
    expect(sheet.querySelector('.ny-steps [aria-current], .ny-steps [data-state]')).toBeNull() // out of the flow: no step lit
    await click(sheet.querySelector('.ny-restore-card')!)
    expect(posts).toEqual([{ path: 'tasks/t_old/unarchive', body: { board: 'default' } }])
    expect(text()).toContain('Kartu dipulihkan ke papan.')
  })

  it('keeps an archived card\'s checklist readable, with no decisions and no "AI sedang mengerjakan" line', async () => {
    // As left when archived from Review: one item decided with a note, one still waiting, one from a sub-card.
    const items = [
      item('o1', 'Tabel harga', 'done', 'e-raka', { note: 'Harga sudah dicek', decidedAt: '2026-12-13T05:00:00.000Z' }),
      item('o2', 'Slide ringkasan', 'in_progress', 'e-ayu', { handedAt: '2026-12-13T04:00:00.000Z' }),
      item('o3', 'Riset pesaing', 'feedback', 'e-bagas', { sourceTaskId: 't_parent', note: 'Tambah satu pesaing' }),
    ]
    const answers = archiveAnswers()
    archive = [OLD]
    localStorage.setItem(ARCHIVE_OPEN_KEY, '1')
    await mount(ADMIN, { answer: (path, init) => (path === 'tasks/t_old/checklist' ? json({ ...OLD_CHECKLIST, items }) : answers(path, init)) })
    await openCard('Riset harga lama')
    const checklist = drawer()!.querySelector('.ny-checklist')!
    const rows = [...checklist.querySelectorAll('.ny-item')]
    expect(rows.map((row) => row.querySelector('.ny-item-title')?.textContent)).toEqual(['Tabel harga', 'Slide ringkasan', 'Riset pesaing'])
    expect(checklist.textContent).toContain('1/3')
    expect(rows[0]!.textContent).toContain('Harga sudah dicek')
    expect(rows[1]!.textContent).toContain('PIC: Ayu Lestari')
    expect(rows[2]!.textContent).toContain('Tambah satu pesaing')
    expect(checklist.textContent).toContain('Kartu diarsipkan; checklist hanya bisa dibaca sampai kartu dipulihkan.')
    expect(checklist.textContent).not.toContain('AI sedang mengerjakan')
    expect(checklist.textContent).not.toContain('Kartu baru maju setelah semua item diputuskan')
    expect(checklist.querySelector('.ny-item-actions')).toBeNull() // no Selesai / Feedback / Ditolak / Batalkan keputusan
    expect(checklist.querySelector('select, textarea')).toBeNull() // no PIC picker, no note form
    expect(buttonIn(rows[2]!, 'Buka detail')).toBeDefined() // reading a sub-card stays possible
    expect(posts).toEqual([])
  })

  it('still tells a done card and a card back with the agent apart from an archived one', async () => {
    await mount(OWNER)
    await openCard('Laporan mingguan')
    expect(drawer()!.querySelector('.ny-checklist')!.textContent).toContain('Kartu sudah selesai.')
    act(() => root!.unmount()); root = undefined
    document.body.replaceChildren()
    CHECKLISTS.t_todo = { ...CHECKLISTS.t_done!, status: 'todo', items: [item('w1', 'Draf ulang', 'feedback', 'e-raka', { note: 'Perbaiki angka' })] }
    try {
      await mount(OWNER)
      await openCard('Riset prospek FMCG')
      const checklist = drawer()!.querySelector('.ny-checklist')!
      expect(checklist.textContent).toContain('AI sedang mengerjakan versi berikutnya; keputusan dibuka lagi saat kartu kembali ke Review.')
      expect(checklist.textContent).not.toContain('Kartu diarsipkan')
      expect(checklist.querySelector('.ny-item-actions')).toBeNull()
    } finally { delete CHECKLISTS.t_todo }
  })

  it('deletes for good after a red confirmation naming the card, then closes the drawer and says so', async () => {
    await openArchived(ADMIN)
    await click(drawer()!.querySelector('.ny-delete-card')!)
    const dialog = deleteDialog('Riset harga lama')!
    expect(dialog.textContent).toContain('Kartu ini dihapus permanen dan tidak bisa dipulihkan.')
    expect(dialog.textContent).not.toContain('tanpa masuk ke kolom Arsip') // it is in Arsip already
    expect(dialog.querySelector('.ny-confirm-card .ny-badge')?.textContent).toBe('Diarsipkan')
    expect(buttonIn(dialog, 'Hapus permanen')?.getAttribute('data-variant') ?? buttonIn(dialog, 'Hapus permanen')?.className).toMatch(/danger/)
    expect(deletes).toEqual([])
    await click(buttonIn(dialog, 'Hapus permanen'))
    await settle()
    expect(deletes).toEqual(['tasks/t_old'])
    expect(drawer()).toBeNull()
    expect(document.querySelector('.ny-board-notice')?.textContent).toBe('Kartu "Riset harga lama" dihapus permanen.')
    expect(cardOf('Riset harga lama')).toBeUndefined()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Lipat kolom Arsip') // not a card that is gone
  })

  it('keeps the drawer open with the reason when Hapus is refused', async () => {
    await openArchived(ADMIN, { path: 'tasks/t_old', error: 'Arsipkan kartu ini dulu sebelum menghapusnya.' })
    await click(drawer()!.querySelector('.ny-delete-card')!)
    const dialog = deleteDialog('Riset harga lama')!
    await click(buttonIn(dialog, 'Hapus permanen'))
    expect(dialog.textContent).toContain('Arsipkan kartu ini dulu sebelum menghapusnya.')
    expect(drawer()).not.toBeNull()
  })

  it('gives a PM Arsipkan and Pulihkan but no Hapus, and an Employee none of them', async () => {
    await openArchived(PM)
    expect(drawer()!.querySelector('.ny-restore-card')).not.toBeNull()
    expect(drawer()!.querySelector('.ny-delete-card')).toBeNull()
    act(() => root!.unmount()); root = undefined
    await openArchived(STAFF_EMPLOYEE)
    expect(drawer()!.querySelector('.ny-archived-note')).not.toBeNull()
    expect(drawer()!.querySelector('.ny-restore-card, .ny-delete-card, .ny-archive-card')).toBeNull()
    act(() => root!.unmount()); root = undefined
    document.body.replaceChildren()
    await mount(STAFF_EMPLOYEE, { answer: archiveAnswers() })
    await openCard('Proposal Toko Maju Jaya')
    expect(drawer()!.querySelector('.ny-archive-card')).toBeNull()
  })

  /* ---------- Hapus straight from Selesai (a done card, Owner and Admin) ---------- */

  const STILL_USED = 'Kartu tidak bisa dihapus karena masih dipakai oleh kartu aktif "Requirement desain dashboard admin Toko Maju" (#t_109, Triase). Selesaikan atau arsipkan kartu tersebut terlebih dulu.'
  const headerActions = () => [...drawer()!.querySelectorAll<HTMLButtonElement>('.ny-modal-actions button:not(.ny-modal-close)')].map((button) => button.getAttribute('aria-label'))

  it('puts Hapus next to Arsipkan in the header of a done card, for Owner and Admin only', async () => {
    await mount(ADMIN, { answer: archiveAnswers() })
    await openCard('Laporan mingguan')
    expect(headerActions()).toEqual(['Arsipkan kartu', 'Hapus kartu permanen'])
    const remove = drawer()!.querySelector<HTMLButtonElement>('.ny-delete-card')!
    expect(remove.textContent?.trim()).toBe('Hapus')
    expect(remove.className).toContain('ny-btn--danger')
    expect(remove.querySelector('svg')).not.toBeNull() // Trash2, at the control size
    expect(cardOf('Laporan mingguan').querySelector('.ny-delete-card, button')).toBeNull() // never on the card itself
    // Not on a card still in the flow: Arsipkan only.
    for (const title of ['Proposal Toko Maju Jaya', 'Riset prospek FMCG', 'Perbaiki crawler']) {
      act(() => root!.unmount()); root = undefined
      document.body.replaceChildren()
      await mount(ADMIN, { answer: archiveAnswers() })
      await openCard(title)
      expect(headerActions(), title).toEqual(['Arsipkan kartu'])
    }
  })

  it('gives a PM only Arsipkan on a done card, and an Employee nothing', async () => {
    await mount(PM, { answer: archiveAnswers() })
    await openCard('Laporan mingguan')
    expect(headerActions()).toEqual(['Arsipkan kartu'])
    act(() => root!.unmount()); root = undefined
    document.body.replaceChildren()
    await mount(STAFF_EMPLOYEE, { answer: archiveAnswers() })
    expect(cardOf('Laporan mingguan')).toBeDefined()
    await openCard('Laporan mingguan')
    expect(drawer()!.querySelector('.ny-archive-card, .ny-delete-card, .ny-restore-card')).toBeNull()
  })

  it('deletes a done card straight from Selesai after a confirmation that it skips Arsip, then focuses Selesai', async () => {
    await mount(ADMIN, { answer: archiveAnswers() })
    await openCard('Laporan mingguan')
    await click(drawer()!.querySelector('.ny-delete-card')!)
    const dialog = deleteDialog('Laporan mingguan')!
    expect(dialog.textContent).toContain('Kartu Selesai ini langsung dihapus tanpa masuk ke kolom Arsip, jadi tidak bisa dipulihkan.')
    // The card that goes (status + title) and what goes with it, each item once.
    expect(dialog.querySelector('.ny-confirm-card .ny-badge')?.textContent).toBe('Selesai')
    expect(dialog.querySelector('.ny-confirm-gone-label')?.textContent).toBe('Ikut terhapus dari Hermes dan Naya')
    expect([...dialog.querySelectorAll('.ny-confirm-gone-list > li')].map((item) => item.textContent)).toEqual(['Hasil kerja agent', 'Catatan', 'Checklist', 'Komentar tim', 'Lampiran'])
    expect(dialog.querySelector('.ny-confirm-icon[data-tone="danger"]')).not.toBeNull()
    expect(buttonIn(dialog, 'Hapus permanen')!.className).toContain('ny-btn--danger')
    expect(deletes).toEqual([])
    await click(buttonIn(dialog, 'Hapus permanen'))
    await settle()
    expect(deletes).toEqual(['tasks/t_done'])
    expect(posts).toEqual([]) // no Arsipkan first: the bridge does both
    expect(drawer()).toBeNull()
    expect(document.querySelector('.ny-board-notice')?.textContent).toBe('Kartu "Laporan mingguan" dihapus permanen.')
    expect(document.querySelector('[role="status"]')?.textContent).toBe('Kartu "Laporan mingguan" dihapus permanen.')
    expect(cardOf('Laporan mingguan')).toBeUndefined()
    // Focus stays in Selesai: on the card that took its place, not on Arsip's toggle.
    expect(document.activeElement).toBe(cardOf('Riset kompetitor'))
    expect(document.activeElement?.closest('.ny-col')?.getAttribute('data-stage')).toBe('done')
    // The last card of Selesai: focus goes to the column's heading.
    await openCard('Riset kompetitor')
    await click(drawer()!.querySelector('.ny-delete-card')!)
    await click(buttonIn(deleteDialog('Riset kompetitor')!, 'Hapus permanen'))
    await settle()
    expect(deletes).toEqual(['tasks/t_done', 'tasks/t_parent'])
    expect(document.activeElement?.tagName).toBe('H2')
    expect(document.activeElement?.textContent).toBe('Selesai')
    expect(document.activeElement?.closest('.ny-col')?.getAttribute('data-stage')).toBe('done')
  })

  it('brings the Selesai tab forward on a phone and focuses the card that took its place', async () => {
    await mount(ADMIN, { phone: true, answer: archiveAnswers() })
    await openCard('Laporan mingguan')
    await click(drawer()!.querySelector('.ny-delete-card')!)
    await click(buttonIn(deleteDialog('Laporan mingguan')!, 'Hapus permanen'))
    await settle()
    const tab = document.querySelector<HTMLElement>('[role="tab"][data-stage="done"]')!
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(cardOf('Riset kompetitor'))
  })

  it('turns only the confirm button while Hapus runs, and keeps the rest waiting', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    await mount(ADMIN, { answer: archiveAnswers(), hold: (_path, init) => (init?.method === 'DELETE' ? held : undefined) })
    await openCard('Laporan mingguan')
    await click(drawer()!.querySelector('.ny-delete-card')!)
    const dialog = deleteDialog('Laporan mingguan')!
    await click(buttonIn(dialog, 'Hapus permanen'))
    const confirm = buttonIn(dialog, 'Hapus permanenMemproses…') ?? buttonIn(dialog, /^Hapus permanen/)!
    expect(confirm.getAttribute('aria-busy')).toBe('true')
    expect(confirm.disabled).toBe(true)
    expect(confirm.querySelector('.ny-btn-spinner')).not.toBeNull()
    expect(buttonIn(dialog, 'Batal')!.disabled).toBe(true)
    const header = drawer()!.querySelector<HTMLButtonElement>('.ny-delete-card')!
    expect(header.disabled).toBe(true)
    expect(header.getAttribute('aria-busy')).toBeNull() // only the button that started it turns
    expect(drawer()!.querySelector<HTMLButtonElement>('.ny-archive-card')!.disabled).toBe(true)
    await act(async () => { release() })
    await settle()
    expect(drawer()).toBeNull()
    expect(deletes).toEqual(['tasks/t_done'])
  })

  it('says in full which active card still uses it when the API refuses (409), and deletes nothing', async () => {
    await mount(ADMIN, { answer: archiveAnswers({ path: 'tasks/t_done', error: STILL_USED }) })
    await openCard('Laporan mingguan')
    await click(drawer()!.querySelector('.ny-delete-card')!)
    const dialog = deleteDialog('Laporan mingguan')!
    await click(buttonIn(dialog, 'Hapus permanen'))
    const alert = dialog.querySelector('.ny-confirm-error[role="alert"]')!
    expect(alert.textContent).toBe(STILL_USED)
    expect(dialog.textContent).not.toContain('Gagal menghapus')
    expect(buttonIn(dialog, 'Hapus permanen')!.disabled).toBe(false) // can try again once that card is done
    expect(drawer()).not.toBeNull()
    expect(cardOf('Laporan mingguan')).toBeDefined()
    expect(document.querySelector('.ny-board-notice')).toBeNull()
  })
})

// Loading states: skeletons shaped like the sections, one spinner on the control that was used (Button `loading`),
// a saving dropdown that waits on its own (SelectField), and actions that hold until the card shows their result.
describe('TaskDetailDrawer: loading states', () => {
  /** A request kept on its way until the test opens it. */
  const gate = () => { let open!: () => void; const ready = new Promise<void>((resolve) => { open = resolve }); return { ready, open } }
  const release = async (held: { open: () => void }) => { await act(async () => { held.open() }); await settle() }
  const postTo = (target: string, held: { ready: Promise<void> }) => (path: string, init?: RequestInit) => (init?.method === 'POST' && path === target ? held.ready : undefined)
  const spinning = () => [...drawer()!.querySelectorAll<HTMLButtonElement>('button[data-loading]')]
  const rows = () => [...drawer()!.querySelectorAll<HTMLElement>('.ny-checklist .ny-item')]
  /** Picks an option of a Radix Select with the keyboard: Enter opens it, Enter on the option picks it. */
  const choose = async (trigger: HTMLElement, label: string) => {
    await act(async () => { trigger.focus(); trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) => node.textContent?.includes(label))
    expect(option, label).toBeDefined()
    await act(async () => { option!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await settle()
  }
  const ARCHIVER = (() => { const can = { ...OWNER.can, archive: true, delete: true }; return { ...OWNER, can } as Me })()

  it('shows a two-column skeleton while the card loads, then holds a skeleton only where a part still loads', async () => {
    const detail = gate()
    const rest = gate()
    await mount(OWNER, { hold: (path, init) => (init?.method === 'POST' ? undefined : path === 'tasks/t_rev' ? detail.ready : path.startsWith('tasks/t_rev/') ? rest.ready : undefined) })
    await openCard('Proposal Toko Maju Jaya')
    const sheet = drawer()!
    // The header keeps what the board already knows; both columns are skeletons shaped like their sections.
    expect(sheet.querySelector('.ny-modal-title')?.textContent).toBe('Proposal Toko Maju Jaya')
    const main = () => sheet.querySelector('.ny-drawer-main')!
    expect(main().getAttribute('aria-busy')).toBe('true')
    expect(main().querySelector('[role="status"]')?.textContent).toBe('Memuat detail tugas…')
    const checklist = main().querySelector('[data-skeleton="main"] [data-skeleton="checklist"]')!
    expect(checklist.textContent).toBe('Checklist Tim')
    expect(checklist.querySelectorAll('.ny-item')).toHaveLength(3)
    expect(checklist.getAttribute('aria-hidden')).toBe('true')
    const rail = sheet.querySelector('.ny-drawer-rail')!
    expect(rail.getAttribute('aria-busy')).toBe('true')
    expect([...rail.querySelectorAll('[data-skeleton="rail"] .ny-rail-title')].map((node) => node.textContent)).toEqual(['Status', 'PIC', 'Langkah Berikutnya', 'Ringkasan'])
    expect(sheet.querySelector('.ny-checklist, [role="tablist"], .ny-steps')).toBeNull()

    // The detail answers: the drawer is usable; the checklist, the plan and the comments still wait in their place.
    await release(detail)
    expect(main().hasAttribute('aria-busy')).toBe(false)
    expect(sheet.querySelector('[data-skeleton="main"], [data-skeleton="rail"]')).toBeNull()
    expect(sheet.querySelector('.ny-steps [aria-current="step"]')?.textContent).toContain('Review')
    expect(main().querySelector('[data-skeleton="checklist"]')).not.toBeNull()
    expect(rail.querySelector('[data-skeleton="next"]')).not.toBeNull()
    const panel = sheet.querySelector('[role="tabpanel"]')!
    expect(panel.querySelector('[data-skeleton="comments"]')).not.toBeNull()
    expect(panel.textContent).not.toContain('Belum ada komentar.')
    expect(sheet.querySelector('[role="tab"] .ny-tab-badge[data-loading]')?.getAttribute('aria-hidden')).toBe('true')

    await release(rest)
    expect(sheet.querySelector('[data-skeleton]')).toBeNull()
    expect(rows()).toHaveLength(3)
    expect(sheet.querySelector('[role="tabpanel"]')!.textContent).toContain('Tolong cek harga di slide 3')
  })

  it('shows a placeholder title (and header slot) for a card the board does not know, until it answers', async () => {
    const detail = gate()
    await mount(ARCHIVER, { hold: (path, init) => (!init?.method && path === 'tasks/t_missing' ? detail.ready : undefined) })
    await openCard('Proposal Toko Maju Jaya')
    await click(buttonIn(drawer()!.querySelector('#ny-rail-related')!.closest('section')!, '#t_missing'))
    const title = drawer()!.querySelector('.ny-modal-title')!
    expect(title.textContent).toBe('Memuat detail tugas…')
    expect(title.querySelector('.ny-skeleton')).not.toBeNull()
    expect(drawer()!.querySelector('.ny-modal-actions .ny-skel-header-action')).not.toBeNull()
    expect(drawer()!.querySelector('.ny-archive-card')).toBeNull() // never "Arsipkan" on a card whose status is unknown
    await release(detail)
    expect(drawer()!.querySelector('.ny-modal-title')?.textContent).toBe('t_missing')
    expect(drawer()!.querySelector('.ny-skel-header-action')).toBeNull()
  })

  it('turns only the pressed decision button; the rest of that item waits, the other items stay as they are', async () => {
    const decision = gate()
    let sent = 0
    await mount(OWNER, { hold: (path, init) => { if (init?.method === 'POST' && path === 'tasks/t_rev/checklist/i1') { sent += 1; return decision.ready } return undefined } })
    await openCard('Proposal Toko Maju Jaya')
    const done = buttonIn(rows()[0]!, 'Selesai')!
    await click(done)
    await click(done) // a second press while it runs sends nothing
    expect(sent).toBe(1)
    expect(spinning()).toEqual([done])
    expect(done.disabled).toBe(true)
    expect(done.getAttribute('aria-busy')).toBe('true')
    expect(done.getAttribute('data-loading')).toBe('icon')
    expect(done.firstElementChild?.classList.contains('ny-spinner')).toBe(true) // in the icon's place: same width
    expect(done.textContent).toBe('SelesaiMenyimpan…') // the label on screen stays; the rest is for screen readers
    for (const label of ['Feedback', 'Ditolak']) {
      const other = buttonIn(rows()[0]!, label)!
      expect(other.disabled, label).toBe(true)
      expect(other.hasAttribute('aria-busy'), label).toBe(false)
    }
    expect(rows()[0]!.querySelector('[aria-label="PIC item"]')!.hasAttribute('data-disabled')).toBe(true)
    for (const row of rows().slice(1)) {
      expect(row.querySelector('[data-loading], [aria-busy="true"], [data-disabled]')).toBeNull()
      expect([...row.querySelectorAll('button')].filter((button) => button.disabled)).toEqual([])
    }
    await release(decision)
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i1', body: { status: 'done', board: 'default' } }])
    expect(spinning()).toEqual([])
    expect(buttonIn(rows()[0]!, 'Selesai')!.disabled).toBe(false)
  })

  it('keeps the button turning until the card has been read again after the action (never clickable on the old state)', async () => {
    const reread = gate()
    let posted = false
    await mount(OWNER, { hold: (path, init) => { if (init?.method === 'POST') { posted = true; return undefined } return posted && path === 'tasks/t_rev/checklist' ? reread.ready : undefined } })
    await openCard('Proposal Toko Maju Jaya')
    const undo = buttonIn(rows()[2]!, 'Batalkan keputusan')!
    await click(undo)
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i3', body: { status: 'in_progress', board: 'default' } }])
    expect(undo.getAttribute('aria-busy')).toBe('true') // sent, but the card does not show it yet
    await release(reread)
    expect(undo.hasAttribute('aria-busy')).toBe(false)
    expect(undo.disabled).toBe(false)
  })

  it('locks the note while a Feedback is saved, with the spinner on Simpan only', async () => {
    const save = gate()
    await mount(OWNER, { hold: postTo('tasks/t_rev/checklist/i1', save) })
    await openCard('Proposal Toko Maju Jaya')
    const row = rows()[0]!
    await click(buttonIn(row, 'Feedback'))
    const note = row.querySelector('textarea')!
    await type(note, 'Angka di slide 3 salah')
    const submit = buttonIn(row, 'Simpan')!
    await click(submit)
    expect(spinning()).toEqual([submit])
    expect(submit.getAttribute('aria-busy')).toBe('true')
    expect(submit.getAttribute('data-loading')).toBe('overlay') // no icon: the label holds the width under the spinner
    expect(note.readOnly).toBe(true)
    expect(buttonIn(row, 'Batal')!.disabled).toBe(true)
    expect(buttonIn(row, 'Feedback')!.disabled).toBe(true)
    await release(save)
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i1', body: { status: 'feedback', note: 'Angka di slide 3 salah', board: 'default' } }])
    expect(row.querySelector('textarea')).toBeNull()
  })

  it('PIC item: only that item\'s field waits ("Menyimpan…"), its decisions are locked, nothing else turns', async () => {
    const save = gate()
    await mount(OWNER, { hold: postTo('tasks/t_rev/checklist/i1/pic', save) })
    await openCard('Proposal Toko Maju Jaya')
    const row = rows()[0]!
    const trigger = row.querySelector<HTMLElement>('[role="combobox"][aria-label="PIC item"]')!
    await choose(trigger, 'Bagas Nugroho')
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    expect(trigger.textContent).toContain('Bagas Nugroho') // the choice is shown while it saves
    expect(row.querySelector('.ny-field-status')?.textContent).toBe('Menyimpan…')
    expect(buttonIn(row, 'Selesai')!.disabled).toBe(true)
    expect(spinning()).toEqual([])
    expect([...drawer()!.querySelectorAll('[role="combobox"][aria-busy="true"]')]).toEqual([trigger])
    await release(save)
    expect(posts).toEqual([{ path: 'tasks/t_rev/checklist/i1/pic', body: { pic: 'e-bagas', board: 'default' } }])
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
    expect(row.querySelector('.ny-field-status')?.textContent).toBe('')
  })

  it('Ganti PIC waits on its own field; a refusal is said under it and the PIC shown goes back', async () => {
    const save = gate()
    await mount(OWNER, { hold: postTo('tasks/t_rev/pic', save), answer: (path, init) => (init?.method === 'POST' && path === 'tasks/t_rev/pic' ? json({ error: 'PIC tidak bisa diganti sekarang.' }, 409) : undefined) })
    await openCard('Proposal Toko Maju Jaya')
    const rail = drawer()!.querySelector('.ny-drawer-rail')!
    const field = (label: string) => rail.querySelector<HTMLElement>(`[role="combobox"][aria-label="${label}"]`)!
    await choose(field('Ganti PIC'), 'Bagas Nugroho')
    expect(field('Ganti PIC').getAttribute('aria-busy')).toBe('true')
    expect(field('Ganti PIC').closest('.ny-field')!.querySelector('.ny-field-status')?.textContent).toBe('Menyimpan…')
    for (const other of ['Setelah review', 'Developer']) {
      expect(field(other).hasAttribute('aria-busy'), other).toBe(false)
      expect(field(other).hasAttribute('data-disabled'), other).toBe(false)
    }
    await release(save)
    expect(field('Ganti PIC').hasAttribute('aria-busy')).toBe(false)
    expect(field('Ganti PIC').textContent).toContain('Ayu Lestari')
    expect(rail.querySelector('#ny-rail-pic')!.closest('section')!.querySelector('[role="alert"]')?.textContent).toBe('PIC tidak bisa diganti sekarang.')
  })

  it('Setelah review waits on its own and locks the member of the plan meanwhile (no spinner there)', async () => {
    const save = gate()
    await mount(OWNER, { hold: postTo('tasks/t_rev/next', save) })
    await openCard('Proposal Toko Maju Jaya')
    const rail = drawer()!.querySelector('.ny-drawer-rail')!
    const field = (label: string) => rail.querySelector<HTMLElement>(`[role="combobox"][aria-label="${label}"]`)!
    await choose(field('Setelah review'), 'Lanjut ke Designer')
    expect(field('Setelah review').getAttribute('aria-busy')).toBe('true')
    expect(field('Developer').hasAttribute('data-disabled')).toBe(true)
    expect(field('Developer').hasAttribute('aria-busy')).toBe(false)
    expect(field('Ganti PIC').hasAttribute('data-disabled')).toBe(false)
    await release(save)
    expect(posts).toEqual([{ path: 'tasks/t_rev/next', body: { step: 'design', pic: null, board: 'default' } }])
    expect(field('Developer').hasAttribute('data-disabled')).toBe(false)
  })

  it('archiving a card in review: the confirm button turns, Batal and the header button wait', async () => {
    const save = gate()
    await mount(ARCHIVER, { hold: postTo('tasks/t_rev/archive', save) })
    await openCard('Proposal Toko Maju Jaya')
    await click(drawer()!.querySelector('.ny-archive-card')!)
    const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((node) => node.textContent?.includes('Arsipkan kartu yang sedang direview?'))!
    const confirm = buttonIn(dialog, 'Arsipkan')!
    await click(confirm)
    expect(confirm.getAttribute('aria-busy')).toBe('true')
    // Its Archive icon gives way to the spinner; the label stays where it was.
    expect(confirm.getAttribute('data-loading')).toBe('icon')
    expect(confirm.querySelector('.ny-btn-spinner')).not.toBeNull()
    expect(confirm.textContent).toBe('ArsipkanMemproses…')
    expect(buttonIn(dialog, 'Batal')!.disabled).toBe(true)
    const header = drawer()!.querySelector<HTMLButtonElement>('.ny-archive-card')!
    expect(header.disabled).toBe(true)
    expect(header.hasAttribute('aria-busy')).toBe(false) // only the button that was pressed turns
    await release(save)
    expect(posts).toEqual([{ path: 'tasks/t_rev/archive', body: { board: 'default' } }])
    expect(dialog.isConnected).toBe(false)
  })

  it('archiving from the header turns the header button itself, its label unchanged', async () => {
    const save = gate()
    await mount(ARCHIVER, { hold: postTo('tasks/t_done/archive', save) })
    await openCard('Laporan mingguan')
    const header = drawer()!.querySelector<HTMLButtonElement>('.ny-archive-card')!
    await click(header)
    expect(header.getAttribute('aria-busy')).toBe('true')
    expect(header.getAttribute('data-loading')).toBe('icon')
    expect(header.textContent).toBe('Arsipkan')
    expect(header.getAttribute('aria-label')).toBe('Arsipkan kartu')
    await release(save)
    expect(posts).toEqual([{ path: 'tasks/t_done/archive', body: { board: 'default' } }])
  })

  it('sends a team comment with the spinner on "Kirim komentar" and the text locked until it is sent', async () => {
    const save = gate()
    await mount(OWNER, { hold: postTo('tasks/t_rev/team-comments', save) })
    await openCard('Proposal Toko Maju Jaya')
    const panel = drawer()!.querySelector('[role="tabpanel"]')!
    const text = panel.querySelector('textarea')!
    await type(text, 'Siap, saya cek')
    const send = buttonIn(panel, 'Kirim komentar')!
    await click(send)
    expect(spinning()).toEqual([send])
    expect(send.getAttribute('data-loading')).toBe('icon')
    expect(text.readOnly).toBe(true)
    await release(save)
    expect(text.value).toBe('')
    expect(text.readOnly).toBe(false)
    expect(send.hasAttribute('aria-busy')).toBe(false)
  })
})
