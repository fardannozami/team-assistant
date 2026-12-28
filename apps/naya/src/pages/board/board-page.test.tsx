// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me } from '../../access.ts'
import { FOCUS_RESTORE_MS } from '../../components/ny-ui/focus-restore.ts'
import type { CardSummary, Task, TaskBoardSnapshot } from '../../types.ts'
import { ARCHIVE_OPEN_KEY, type ArchiveBoard, type ArchivedTask } from './archive-model.ts'
import { BoardPage } from './BoardPage.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const see = (all: boolean) => ({ allTasks: all, agents: all, calendar: all, usage: all, videos: all, jobs: all, ideas: all, brands: false })
const OWNER: Me = { user: { id: 'u1', name: 'Raka Pratama', email: 'raka@digdaya.test', role: 'Owner', employeeId: 'e-raka', lead: null }, can: { instruct: true, review: true, comment: true, manageAgents: true, chat: [], see: see(true) }, agents: [], hermes: true }
const EMPLOYEE: Me = { user: { id: 'u2', name: 'Ayu Lestari', email: 'ayu@digdaya.test', role: 'Employee', employeeId: 'e-ayu', lead: null }, can: { instruct: false, review: false, comment: true, manageAgents: false, chat: [], see: see(false) }, agents: [], hermes: true }

const TASKS: Task[] = [
  { id: 't_1', title: 'Riset prospek FMCG', status: 'todo', board: 'default', priority: 2 },
  { id: 't_2', title: 'Perbaiki crawler', status: 'blocked', board: 'default', assignee: 'claude', priority: 3 },
  { id: 't_3', title: 'Draf proposal', status: 'review', board: 'default', priority: 1 },
  { id: 't_4', title: 'Arsip lama', status: 'archived', board: 'default' },
  { id: 't_5', title: 'Susun spesifikasi', status: 'running', board: 'default', assignee: 'claude', priority: 1, private: true },
  { id: 't_6', title: 'Rilis landing page', status: 'done', board: 'default' },
]
const CARDS: CardSummary[] = [
  { board: 'default', taskId: 't_3', pic: 'e-ayu', picName: 'Ayu Lestari', group: null, next: { step: 'development', pic: null, suggested: { id: 'e-bagas', name: 'Bagas Nugroho', presence: 'standby' } }, done: 0, total: 8 },
  { board: 'default', taskId: 't_6', pic: null, picName: null, group: 'design', next: null, done: 3, total: 3 },
]

let root: Root | undefined
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.replaceChildren(); localStorage.clear() })

const ONE_BOARD: TaskBoardSnapshot['boards'] = [{ slug: 'default', name: 'Default', current: true, total: 0 }]

async function renderBoard(me: Me, tasks: Task[] = TASKS, boards: ArchiveBoard[] = ONE_BOARD!, brands: unknown[] = [], archived: ArchivedTask[] = []) {
  const snapshot: TaskBoardSnapshot = { tasks: { availability: 'available', data: tasks }, boards, fetchedAt: '2026-12-15T03:00:00.000Z' }
  const answers: Record<string, unknown> = {
    tasks: snapshot, cards: CARDS, people: [], office: { stations: [] }, brands: { brands, canEdit: false },
    'tasks/archived': { tasks: { availability: 'available', data: archived }, fetchedAt: '2026-12-15T03:00:00.000Z' },
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = url.split('/naya/')[1]?.split('?')[0] ?? ''
    return new Response(JSON.stringify(answers[path] ?? {}))
  }))
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root!.render(<MeContext.Provider value={me}><BoardPage/></MeContext.Provider>) })
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

const text = () => document.body.textContent ?? ''
const byLabel = (label: string) => document.querySelectorAll(`[aria-label="${label}"]`)
// A key press, then let the requests it starts (people, brands for the instruction form) settle.
const press = async (key: string) => {
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

describe('Papan Tugas', () => {
  it('shows the four columns with one-row headers, "Tertahan", the checklist badge and hides archived cards', async () => {
    await renderBoard(OWNER)
    const titles = [...document.querySelectorAll('.ny-col-title')].map((node) => node.textContent)
    expect(titles).toEqual(['Masuk', 'Dikerjakan AI', 'Review', 'Selesai'])
    expect(text()).toContain('Tertahan')
    expect(text()).not.toContain('Butuh keputusan Anda')
    expect(text()).not.toContain('Status berpindah otomatis')
    expect(text()).not.toContain('Arsip lama')
    expect(document.querySelectorAll('.ny-card[tabindex="0"]')).toHaveLength(1)
    expect(document.querySelector('[draggable]')).toBeNull()
  })

  it('gives every card the same 4-level priority line, with tooltip and accessible name', async () => {
    await renderBoard(OWNER, [...TASKS, { id: 't_7', title: 'Tanpa nilai', status: 'todo', board: 'default', priority: 0 }, { id: 't_8', title: 'Sangat penting', status: 'todo', board: 'default', priority: 5 }])
    const lineOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.ny-card')].find((node) => node.querySelector('.ny-card-title')?.textContent === title)!.querySelector('.ny-card-prio')!
    const cases: [string, string, string][] = [
      ['Sangat penting', 'high', 'Prioritas Tinggi (P5)'],
      ['Perbaiki crawler', 'high', 'Prioritas Tinggi (P3)'],
      ['Riset prospek FMCG', 'medium', 'Prioritas Sedang (P2)'],
      ['Susun spesifikasi', 'low', 'Prioritas Rendah (P1)'],
      ['Tanpa nilai', 'none', 'Tanpa prioritas'],
      ['Rilis landing page', 'none', 'Tanpa prioritas'], // no priority at all
    ]
    for (const [title, level, label] of cases) {
      const line = lineOf(title)
      expect(line.getAttribute('data-level'), title).toBe(level)
      expect(line.getAttribute('title'), title).toBe(label)
      expect(line.getAttribute('aria-label'), title).toBe(label)
    }
    // Every card, whatever its priority, starts with the line, so the titles line up.
    const cards = [...document.querySelectorAll('.ny-card')]
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.every((card) => card.querySelector('.ny-card-main')?.firstElementChild?.classList.contains('ny-card-prio'))).toBe(true)
  })

  it('keeps cards Trello-clean: priority line, title, one micro footer', async () => {
    await renderBoard(OWNER)
    const cardOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.ny-card')].find((node) => node.querySelector('.ny-card-title')?.textContent === title)!
    // Gone from the card face: #id, board pill, sub-status, progress bar, handoff pill, "Belum ada PIC", "Menunggu agent".
    const board = document.querySelector('.ny-board')?.textContent ?? ''
    for (const gone of ['#t_', 'default', 'Antri', 'Lanjut ke Developer', 'Bagas Nugroho', 'Belum ada PIC', 'Menunggu agent']) expect(board).not.toContain(gone)
    expect(document.querySelector('.ny-progress, .ny-tag, .ny-card-next')).toBeNull()

    const todo = cardOf('Riset prospek FMCG') // P2, nothing else: line + title, no footer
    expect(todo.querySelector('.ny-card-prio')?.getAttribute('data-level')).toBe('medium')
    expect(todo.querySelector('.ny-card-prio')?.getAttribute('title')).toBe('Prioritas Sedang (P2)')
    expect(todo.querySelector('.ny-card-foot')).toBeNull()
    expect(todo.querySelector('.ny-card-title')?.getAttribute('title')).toBe('Riset prospek FMCG')

    const blocked = cardOf('Perbaiki crawler') // P3, blocked: red bar, "Tertahan", no agent while blocked
    expect(blocked.dataset.blocked).toBe('true')
    expect(blocked.querySelector('.ny-card-prio')?.getAttribute('data-level')).toBe('high')
    expect(blocked.querySelector('.ny-card-blocked')?.textContent).toContain('Tertahan')
    expect(blocked.querySelector('.ny-card-agent')).toBeNull()

    const running = cardOf('Susun spesifikasi') // P1: blue line; lock + working agent, no avatar without PIC
    expect(running.querySelector('.ny-card-prio')?.getAttribute('data-level')).toBe('low')
    expect(running.querySelector('.ny-card-lock')?.getAttribute('title')).toBe('Kartu privat')
    expect(running.querySelector('.ny-card-agent')?.getAttribute('title')).toBe('Agent: Coder')
    expect(running.querySelector('.ny-card-avatar')).toBeNull()

    const review = cardOf('Draf proposal') // checklist 0/8 and the PIC avatar
    expect(review.querySelector('.ny-card-check')?.textContent).toContain('0/8')
    expect(review.querySelector('.ny-card-check')?.hasAttribute('data-full')).toBe(false)
    expect(review.querySelector('.ny-card-avatar')?.textContent).toBe('AL')
    expect(review.querySelector('.ny-card-avatar')?.getAttribute('title')).toBe('PIC: Ayu Lestari')
    expect(review.getAttribute('aria-label')).toBe('Draf proposal. Menunggu review. Prioritas Rendah (P1). Checklist: 0 dari 8 item selesai. PIC Ayu Lestari. Buka detail tugas.')

    const done = cardOf('Rilis landing page') // full checklist turns green; a team PIC gets a team badge
    expect(done.querySelector('.ny-card-check')?.hasAttribute('data-full')).toBe(true)
    expect(done.querySelector('.ny-card-check')?.textContent).toContain('3/3')
    expect(done.querySelector('.ny-card-avatar')?.getAttribute('data-kind')).toBe('team')
  })

  it('keeps the toolbar to one slim row: no title block, no shortcut legend, refresh as an icon', async () => {
    await renderBoard(OWNER)
    expect(document.querySelector('h1')?.className).toBe('ny-sr-only')
    expect(text()).not.toContain('Semua tugas tim AI dari Kanban Hermes')
    expect(text()).not.toContain('instruksi baru ·')
    expect(text()).not.toContain('Diperbarui')
    expect(document.querySelector('.ny-refresh')).toBeNull()
    expect(byLabel('Segarkan papan')).toHaveLength(1)
    expect(document.querySelector('.ny-board-meta')).toBeNull() // no filter on: no chips row
    expect((document.getElementById('ny-board-search') as HTMLInputElement).placeholder).toBe('Cari judul…')
  })

  it('gives Owner/Admin/PM the instruction entry points and "PIC Saya"', async () => {
    await renderBoard(OWNER)
    expect(text()).toContain('Instruksi Baru')
    expect(byLabel('Buat instruksi baru')).toHaveLength(2) // "+" on Masuk and the phone FAB
    expect([...document.querySelectorAll('button')].some((button) => button.textContent?.includes('PIC Saya'))).toBe(true)
    await press('n')
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toContain('Apa yang perlu dikerjakan tim AI?')
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement?.id).toMatch(/-name$/) // the title field ([data-autofocus])
    await act(async () => { dialog!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('does not light a tooltip when focus returns to its trigger after a dialog or popover closes (G-59)', async () => {
    await renderBoard(OWNER)
    const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
    const tooltip = () => document.querySelector('[role="tooltip"], .ny-tooltip')

    // Dialog: "Instruksi Baru" opens the instruction form; Escape closes it and focus goes back to the button.
    const create = [...document.querySelectorAll<HTMLButtonElement>('.ny-board-bar button')].find((button) => button.textContent?.includes('Instruksi Baru'))!
    await act(async () => { create.focus() })
    await act(async () => { create.click() })
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    await act(async () => { document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await settle()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(create)
    expect(tooltip()).toBeNull()

    // Popover: same for the Filter button.
    const filter = [...document.querySelectorAll<HTMLButtonElement>('.ny-board-bar button')].find((button) => button.textContent?.startsWith('Filter'))!
    await act(async () => { filter.focus() })
    await act(async () => { filter.click() })
    expect(document.querySelector('[aria-label="Filter papan"]')).not.toBeNull()
    await act(async () => { document.querySelector('[aria-label="Filter papan"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await settle()
    expect(document.querySelector('[aria-label="Filter papan"]')).toBeNull()
    expect(document.activeElement).toBe(filter)
    expect(tooltip()).toBeNull()
  })

  it('still shows the tooltip when a trigger gets focus the normal way (keyboard Tab, no overlay closing)', async () => {
    await renderBoard(OWNER)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, FOCUS_RESTORE_MS + 50)) }) // the quiet moment of the previous test
    const create = [...document.querySelectorAll<HTMLButtonElement>('.ny-board-bar button')].find((button) => button.textContent?.includes('Instruksi Baru'))!
    await act(async () => { create.focus() })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
    expect(document.querySelector('.ny-tooltip')?.textContent).toContain('Instruksi baru (N)')
  })

  it('keeps every create path away from an Employee (strict role guard)', async () => {
    await renderBoard(EMPLOYEE)
    expect(text()).not.toContain('Instruksi Baru')
    expect(byLabel('Buat instruksi baru')).toHaveLength(0)
    expect(document.querySelector('.ny-fab')).toBeNull()
    expect([...document.querySelectorAll('button')].some((button) => button.textContent?.includes('PIC Saya'))).toBe(false)
    await press('n')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('says why the board is empty, per role', async () => {
    await renderBoard(EMPLOYEE, [])
    expect(text()).toContain('Belum ada kartu yang ditugaskan kepada Anda.')
    expect(text()).not.toContain('Instruksi Baru')
    act(() => root!.unmount()); root = undefined
    await renderBoard(OWNER, [])
    expect(text()).toContain('Kanban Hermes masih kosong. Mulai dengan tombol "Instruksi Baru".')
  })

  it('draws every icon with lucide (no Unicode glyphs or emoji) on the control scale', async () => {
    await renderBoard(OWNER)
    const page = document.querySelector('.ny-board-page')!
    expect(page.textContent).not.toMatch(/[⚠☑🔒↻☾☀○✓✕×▦+!]/u)
    // Toolbar: search icon, PIC Saya, refresh, Instruksi Baru (and the filter button) carry an svg icon.
    const bar = document.querySelector('.ny-board-bar')!
    expect(bar.querySelector('.ny-input-leading svg')).not.toBeNull()
    expect(bar.querySelector('[aria-label="Segarkan papan"] svg')).not.toBeNull()
    for (const label of ['Filter', 'PIC Saya', 'Instruksi Baru']) {
      const button = [...bar.querySelectorAll('button')].find((node) => node.textContent?.trim().startsWith(label))
      expect(button?.classList.contains('ny-btn'), label).toBe(true)
      expect(button?.querySelector('svg'), label).not.toBeNull()
    }
    expect(bar.querySelector('select')).toBeNull()
    // Cards: lucide icons inside badges, avatars from the palette (never an inset focus-like ring).
    const blocked = [...document.querySelectorAll('.ny-card-blocked')]
    expect(blocked.length).toBeGreaterThan(0)
    expect(blocked.every((node) => node.querySelector('svg'))).toBe(true)
    expect(document.querySelector('.ny-card-lock svg')).not.toBeNull()
    const team = document.querySelector('.ny-card-avatar[data-kind="team"]')
    expect(team?.classList.contains('ny-ui-avatar')).toBe(true)
    expect(team?.getAttribute('data-tone')).toBe('4') // Designer
  })

  it('switches boards with a Radix select instead of a native one', async () => {
    const boards = [{ slug: 'default', name: 'Default', current: true, total: 5 }, { slug: 'riset', name: 'Riset', current: false, total: 0 }]
    await renderBoard(OWNER, TASKS, boards)
    const trigger = document.querySelector<HTMLButtonElement>('.ny-board-bar [role="combobox"]')
    expect(trigger?.getAttribute('aria-label')).toBe('Board')
    expect(trigger?.textContent).toContain('Semua board')
    expect(document.querySelector('.ny-board-bar select')).toBeNull()
  })

  it('builds the whole instruction form from redesign primitives: Radix pickers, lucide attach button (G-61, G-87)', async () => {
    const boards = [{ slug: 'default', name: 'Default', current: true, total: 5 }, { slug: 'riset', name: 'Riset', current: false, total: 0 }]
    const brands = [{ id: 'b_dig', name: 'Digdaya', isDefault: true }, { id: 'b_kopi', name: 'Kopi Nusantara', isDefault: false }]
    await renderBoard({ ...OWNER, can: { ...OWNER.can, see: { ...OWNER.can.see, brands: true } } }, TASKS, boards, brands)
    await press('n')
    const dialog = document.querySelector('[role="dialog"]')!
    const triggers = [...dialog.querySelectorAll<HTMLElement>('[role="combobox"]')]
    expect(triggers.map((node) => node.getAttribute('aria-label'))).toEqual(['Brand', 'Board', 'PIC (yang mereview hasilnya)', 'Setelah review'])
    expect(triggers[0]!.textContent).toContain('Digdaya (Utama)') // starts on the default brand, as before; "Utama" since R-F6 #9
    expect(triggers[2]!.textContent).toContain('Otomatis')
    expect(triggers[3]!.textContent).toContain('Otomatis')
    // No native <select> left (Radix keeps a hidden one for forms, aria-hidden), no legacy chip, no emoji.
    expect([...dialog.querySelectorAll('select')].filter((node) => node.getAttribute('aria-hidden') !== 'true')).toHaveLength(0)
    expect(dialog.querySelector('.select-label, .chip-button, .image-attach')).toBeNull()
    expect(dialog.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}\u2715]/u)
    const attach = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Lampirkan gambar')
    expect(attach?.classList.contains('ny-btn')).toBe(true)
    expect(attach?.querySelector('svg')).not.toBeNull()
  })

  it('shows a missing title under the Judul field and keeps the actions in the pinned footer', async () => {
    await renderBoard(OWNER)
    await press('n')
    const dialog = document.querySelector('[role="dialog"]')!
    const form = dialog.querySelector('form')!
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    const input = dialog.querySelector<HTMLInputElement>('input.ny-input')!
    expect(input.getAttribute('aria-invalid')).toBe('true')
    const message = document.getElementById(input.getAttribute('aria-describedby')!)
    expect(message?.textContent).toBe('Judul wajib diisi.')
    expect(message?.closest('.ny-field')).toBe(input.closest('.ny-field'))
    expect(document.activeElement).toBe(input)
    expect(dialog.querySelector('.ny-instruction-foot .ny-form-actions')?.textContent).toContain('Kirim ke Naya')
  })

  it('opens the filter popover with "F" and closes it with Escape', async () => {
    await renderBoard(OWNER)
    await press('f')
    const panel = document.querySelector('[aria-label="Filter papan"]')
    expect(panel?.textContent).toContain('Tanpa centang: semua status kecuali Diarsipkan.')
    await act(async () => { panel!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(document.querySelector('[aria-label="Filter papan"]')).toBeNull()
  })

  it('focuses search on "/" and narrows the columns with a counter', async () => {
    await renderBoard(OWNER)
    await press('/')
    const search = document.getElementById('ny-board-search') as HTMLInputElement
    expect(document.activeElement).toBe(search)
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setValue.call(search, 'crawler')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect([...document.querySelectorAll('.ny-col-count')].map((node) => node.querySelector('[aria-hidden]')?.textContent)).toEqual(['0 / 1', '1 / 2', '0 / 1', '0 / 1'])
    expect(text()).toContain('1 dari 2 kartu ditampilkan')
    expect(text()).toContain('Tidak ada kartu yang cocok dengan filter.')
    expect([...document.querySelectorAll('.ny-chip-remove')].map((chip) => chip.getAttribute('aria-label'))).toEqual(['Hapus filter Kata kunci "crawler"'])
  })
})

describe('Papan Tugas: Arsip, the fifth column', () => {
  const ARCHIVED: ArchivedTask[] = [
    { id: 't_a1', title: 'Riset harga lama', status: 'archived', board: 'default', priority: 1, archivedAt: '2026-12-14T03:00:00.000Z', archivedBy: 'Raka Pratama', archivedFrom: 'done' },
    { id: 't_a2', title: 'Proposal batal', status: 'archived', board: 'default', archivedAt: '2026-12-13T03:00:00.000Z', archivedFrom: 'review' },
  ]
  const WITH_ARCHIVE: ArchiveBoard[] = [{ slug: 'default', name: 'Default', current: true, total: 5, archived: 2 }]
  const archiveReads = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/tasks/archived')).length
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  const column = () => document.querySelector<HTMLElement>('.ny-board > .ny-col-archive')!

  it('starts folded: a strip "Arsip (N)" right of Selesai, with nothing read until it is opened', async () => {
    await renderBoard(OWNER, TASKS, WITH_ARCHIVE, [], ARCHIVED)
    const columns = [...document.querySelectorAll('.ny-board > .ny-col')]
    expect(columns).toHaveLength(5)
    expect(columns.at(-1)?.getAttribute('data-stage')).toBe('archived')
    expect(document.querySelector('.ny-board')?.getAttribute('data-archive')).toBe('folded')
    const toggle = column().querySelector<HTMLButtonElement>('.ny-archive-toggle')!
    expect(column().hasAttribute('data-folded')).toBe(true)
    expect(toggle.textContent).toBe('Arsip (2)')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.querySelector('svg')).not.toBeNull()
    expect([...document.querySelectorAll('.ny-jump')].at(-1)?.textContent).toBe('Arsip 2')
    expect(archiveReads()).toBe(0)
    expect(text()).not.toContain('Riset harga lama')
  })

  it('opens on a click, reads the archived cards then, remembers it, and folds back with focus on the toggle', async () => {
    await renderBoard(OWNER, TASKS, WITH_ARCHIVE, [], ARCHIVED)
    await act(async () => { column().querySelector<HTMLButtonElement>('.ny-archive-toggle')!.click() })
    await settle()
    expect(archiveReads()).toBe(1)
    expect(localStorage.getItem(ARCHIVE_OPEN_KEY)).toBe('1')
    expect(document.querySelector('.ny-board')?.getAttribute('data-archive')).toBe('open')
    expect(column().hasAttribute('data-folded')).toBe(false)
    expect(column().querySelector('.ny-col-title')?.textContent).toBe('Arsip')
    expect([...column().querySelectorAll('.ny-card-title')].map((node) => node.textContent)).toEqual(['Riset harga lama', 'Proposal batal'])
    expect(column().querySelector('.ny-card-from')?.textContent).toBe('Dari Selesai')
    expect(column().querySelector('.ny-card-archived')?.getAttribute('aria-label')).toMatch(/^Riset harga lama\. Diarsipkan .+ oleh Raka Pratama\. Dari Selesai\. Prioritas Rendah \(P1\)\. Buka detail tugas\.$/)
    const fold = column().querySelector<HTMLButtonElement>('[aria-label="Lipat kolom Arsip"]')!
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(fold) // focus follows the control that took the toggle's place
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
    expect(document.querySelector('.ny-tooltip')).toBeNull() // quietly: no tooltip over the first archived card (G-59)
    await act(async () => { fold.click() })
    expect(localStorage.getItem(ARCHIVE_OPEN_KEY)).toBe('0')
    expect(column().hasAttribute('data-folded')).toBe(true)
    expect(document.activeElement).toBe(column().querySelector('.ny-archive-toggle'))
  })

  it('opens as the person left it, and says when nothing is archived', async () => {
    localStorage.setItem(ARCHIVE_OPEN_KEY, '1')
    await renderBoard(OWNER, TASKS, [{ ...WITH_ARCHIVE[0]!, archived: 0 }], [], [])
    expect(document.querySelector('.ny-board')?.getAttribute('data-archive')).toBe('open')
    expect(archiveReads()).toBe(1)
    expect(column().textContent).toContain('Belum ada kartu yang diarsipkan.')
  })

  it('narrows with the board\'s search, not with its PIC or status filters', async () => {
    localStorage.setItem(ARCHIVE_OPEN_KEY, '1')
    await renderBoard(OWNER, TASKS, WITH_ARCHIVE, [], ARCHIVED)
    const search = document.getElementById('ny-board-search') as HTMLInputElement
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setValue.call(search, 'proposal')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect([...column().querySelectorAll('.ny-card-title')].map((node) => node.textContent)).toEqual(['Proposal batal'])
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setValue.call(search, 'tidak ada')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(column().textContent).toContain('Tidak ada kartu arsip yang cocok dengan pencarian.')
  })

  it('keeps the board, not "Belum ada tugas", when every card is archived', async () => {
    await renderBoard(OWNER, [], WITH_ARCHIVE, [], ARCHIVED)
    expect(text()).not.toContain('Kanban Hermes masih kosong')
    expect(column().querySelector('.ny-archive-toggle')?.textContent).toBe('Arsip (2)')
  })

  it('shows an Employee the column too (the API sends only the cards they may open)', async () => {
    await renderBoard(EMPLOYEE, TASKS, [{ ...WITH_ARCHIVE[0]!, archived: 1 }], [], ARCHIVED.slice(0, 1))
    expect(column().querySelector('.ny-archive-toggle')?.textContent).toBe('Arsip (1)')
  })
})
