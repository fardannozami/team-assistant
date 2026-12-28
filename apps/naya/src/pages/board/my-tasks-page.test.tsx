// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me } from '../../access.ts'
import type { CardSummary, InboxEntry, Member, Task, TaskBoardSnapshot } from '../../types.ts'
import { MyTasks } from '../MyTasks.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const see = (all: boolean) => ({ allTasks: all, agents: all, calendar: all, usage: all, videos: all, jobs: all, ideas: all, brands: false })
const OWNER: Me = { user: { id: 'u1', name: 'Raka Pratama', email: 'raka@digdaya.test', role: 'Owner', employeeId: 'e-raka', lead: null }, can: { instruct: true, review: true, comment: true, manageAgents: true, chat: [], see: see(true) }, agents: [], hermes: true }
const EMPLOYEE: Me = { user: { id: 'u2', name: 'Ayu Lestari', email: 'ayu@digdaya.test', role: 'Employee', employeeId: 'e-ayu', lead: null }, can: { instruct: false, review: false, comment: true, manageAgents: false, chat: [], see: see(false) }, agents: [], hermes: true }

const member = (id: string, name: string, pool: Member['pool']): Member => ({ id, name, team: null, lead: null, pool, presence: 'standby', userId: null, load: 0 })
const PEOPLE: Member[] = [member('e-raka', 'Raka Pratama', 'review'), member('e-ayu', 'Ayu Lestari', 'design')]

// Raka's cards: PIC Raka, plus t_r1 (PIC Ayu) because an item on it waits on him (inbox). t_other is Ayu's only.
const TASKS: Task[] = [
  { id: 't_b1', title: 'Crawler tertahan', status: 'blocked', board: 'default', priority: 1 },
  { id: 't_b2', title: 'Tagihan tertahan', status: 'blocked', board: 'default', priority: 3 },
  { id: 't_r1', title: 'Proposal Toko Maju', status: 'review', board: 'default', priority: 1 },
  { id: 't_r2', title: 'Naskah video', status: 'review', board: 'default', priority: 3 },
  { id: 't_todo', title: 'Riset prospek', status: 'todo', board: 'default', priority: 3, private: true },
  { id: 't_run', title: 'Susun spesifikasi', status: 'running', board: 'default', assignee: 'claude', priority: 1 },
  { id: 't_done', title: 'Laporan mingguan', status: 'done', board: 'default' },
  { id: 't_arc', title: 'Arsip lama', status: 'archived', board: 'default' },
  { id: 't_other', title: 'Desain banner Ayu', status: 'running', board: 'default', priority: 2 },
  { id: 't_mkt', title: 'Kampanye Ramadan', status: 'review', board: 'marketing', priority: 2 },
]
const summary = (taskId: string, pic: string | null, board = 'default'): CardSummary => ({ board, taskId, pic, picName: PEOPLE.find((person) => person.id === pic)?.name ?? null, group: null, next: null, done: 0, total: 0 })
const CARDS: CardSummary[] = [
  ...['t_b1', 't_b2', 't_todo', 't_run', 't_arc'].map((id) => summary(id, 'e-raka')),
  { ...summary('t_r2', 'e-raka'), done: 1, total: 3 }, { ...summary('t_done', 'e-raka'), done: 2, total: 2 },
  summary('t_r1', 'e-ayu'), summary('t_other', 'e-ayu'), summary('t_mkt', 'e-raka', 'marketing'),
]
const INBOX: InboxEntry[] = [{ id: 't_r1', board: 'default', title: 'Proposal Toko Maju', assignee: null, pending: 1, total: 2, waitingSince: null, stale: false }]
const BOARDS: TaskBoardSnapshot['boards'] = [{ slug: 'default', name: 'Default', current: true, total: 9 }, { slug: 'marketing', name: 'Marketing', current: false, total: 1 }]

let root: Root | undefined
beforeEach(() => { window.history.replaceState(null, '', '#/my-tasks') })
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.replaceChildren() })

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

/** `answer`: a test's own reply for a request (a deletion and what the lists say after it), before the defaults. */
async function mount(me: Me, { tasks = TASKS, inbox = INBOX, boards = BOARDS, fail = false, answer }: {
  tasks?: Task[]; inbox?: InboxEntry[]; boards?: TaskBoardSnapshot['boards']; fail?: boolean; answer?: (path: string, init?: RequestInit) => Response | undefined
} = {}) {
  const snapshot: TaskBoardSnapshot = { tasks: { availability: 'available', data: tasks }, boards, fetchedAt: '2026-12-15T03:00:00.000Z' }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.split('/naya/')[1]?.split('?')[0] ?? ''
    const own = answer?.(path, init)
    if (own) return own
    if (fail && path === 'tasks') return json({ error: 'Hermes sedang sibuk.' }, 503)
    if (path === 'tasks') return json(snapshot)
    if (path === 'cards') return json(CARDS)
    if (path === 'inbox') return json(inbox)
    if (path === 'people') return json(PEOPLE)
    if (path === 'office') return json({ stations: [] })
    if (path === 'brands') return json({ brands: [], canEdit: false })
    if (/^tasks\/[^/]+\/checklist$/.test(path)) return json({ status: 'review', pic: null, pool: 'review', group: null, next: null, continuesFrom: null, continuedTo: null, continuedStep: null, items: [] })
    if (/^tasks\/[^/]+\/team-comments$/.test(path)) return json([])
    return json({ error: 'Task tidak dikenal.' }, 404)
  }))
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }))
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root!.render(<MeContext.Provider value={me}><MyTasks/></MeContext.Provider>) })
  await settle()
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)) })
const text = () => document.body.textContent ?? ''
const titlesIn = (group: string) => [...document.querySelectorAll(`.ny-group[data-group="${group}"] .ny-row-title`)].map((node) => node.textContent)
const groups = () => [...document.querySelectorAll('.ny-group-title')].map((node) => node.textContent)
const counters = () => [...document.querySelectorAll('.ny-group-count')].map((node) => node.querySelector('[aria-hidden]')?.textContent)
const rowOf = (title: string) => [...document.querySelectorAll<HTMLButtonElement>('.ny-row')].find((node) => node.querySelector('.ny-row-title')?.textContent === title)!
const drawer = () => document.querySelector<HTMLElement>('[role="dialog"][data-variant="sheet"]')
const press = async (key: string) => {
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })
  await settle()
}
const keyOn = async (element: Element, key: string) => { await act(async () => { element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) }) }
const toolbarButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.ny-board-bar button')].find((button) => button.textContent?.trim().startsWith(label))
const doneToggle = () => document.querySelector<HTMLButtonElement>('.ny-group[data-group="done"] .ny-group-toggle')!
const typeSearch = async (value: string) => {
  const search = document.getElementById('ny-my-search') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, value)
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Tugas Saya: a grouped action list, not a board', () => {
  it('groups my tasks by what I have to do, in priority order, with Selesai folded', async () => {
    await mount(OWNER)
    expect(document.querySelector('.ny-board, .ny-col, .ny-card, [role="tablist"]')).toBeNull()
    expect(groups()).toEqual(['Tertahan', 'Perlu Review', 'Sedang Berjalan & Antrean', 'Selesai'])
    expect(titlesIn('blocked')).toEqual(['Tagihan tertahan', 'Crawler tertahan'])
    expect(titlesIn('review')).toEqual(['Naskah video', 'Kampanye Ramadan', 'Proposal Toko Maju'])
    expect(titlesIn('active')).toEqual(['Susun spesifikasi', 'Riset prospek']) // running first
    expect(counters()).toEqual(['2', '3', '2', '1'])
    expect(text()).not.toContain('Desain banner Ayu') // someone else's task
    expect(text()).not.toContain('Arsip lama')
    // Selesai: folded by default, opened by its header (a disclosure button).
    expect(doneToggle().getAttribute('aria-expanded')).toBe('false')
    expect(titlesIn('done')).toEqual([])
    await act(async () => { doneToggle().click() })
    expect(doneToggle().getAttribute('aria-expanded')).toBe('true')
    expect(titlesIn('done')).toEqual(['Laporan mingguan'])
  })

  it('keeps the shell header the only visible title and shares the Papan Tugas toolbar', async () => {
    await mount(OWNER)
    expect([...document.querySelectorAll('h1')].map((node) => [node.textContent, node.className])).toEqual([['Tugas Saya', 'ny-sr-only']])
    expect(document.querySelector('.ny-mytasks .ny-board-bar')).not.toBeNull()
    expect(text()).not.toContain('KEPUTUSAN ANDA')
    expect(text()).not.toContain('PIC Saya')
    expect(text()).not.toContain('Diperbarui') // fresh data: no stale pill
    expect(document.querySelectorAll('[aria-label="Segarkan Tugas Saya"]')).toHaveLength(1)
    const trigger = document.querySelector<HTMLButtonElement>('.ny-board-bar [role="combobox"]')
    expect(trigger?.getAttribute('aria-label')).toBe('Board')
    expect(trigger?.textContent).toContain('Semua board')
    expect((document.getElementById('ny-my-search') as HTMLInputElement).placeholder).toBe('Cari judul…')
    expect(document.querySelector('[draggable]')).toBeNull()
    expect(document.querySelector('.ny-mytasks')!.textContent).not.toMatch(/[⚠☑🔒↻☾☀○✓✕×▦+!]/u)
  })

  it('draws a clean row: vertical priority bar, title, micro line, badges, avatar and chevron', async () => {
    await mount(OWNER)
    const blocked = rowOf('Tagihan tertahan')
    const bar = blocked.querySelector('.ny-row-prio')!
    expect([bar.getAttribute('data-level'), bar.getAttribute('aria-label'), bar.getAttribute('role')]).toEqual(['high', 'Prioritas Tinggi (P3)', 'img'])
    expect(blocked.querySelector('.ny-row-blocked')?.textContent).toBe('Tertahan')
    expect(blocked.querySelector('.ny-row-blocked svg')).not.toBeNull()
    expect(blocked.querySelector('.ny-row-avatar')?.getAttribute('title')).toBe('PIC: Raka Pratama')
    expect(blocked.querySelector('.ny-row-chevron')).not.toBeNull()
    expect(blocked.querySelector('.ny-row-sub')).toBeNull() // nothing to say: no micro line
    expect(blocked.querySelector('.ny-row-title')?.getAttribute('title')).toBe('Tagihan tertahan')
    // The board shows only for a non-default board while "Semua board" is on.
    const marketing = rowOf('Kampanye Ramadan')
    expect(marketing.querySelector('.ny-row-board')?.textContent).toBe('Marketing')
    expect(marketing.getAttribute('aria-label')).toBe('Kampanye Ramadan. Board Marketing. Menunggu review. Prioritas Sedang (P2). PIC Raka Pratama. Buka detail tugas.')
    // Running: the working agent; private: the lock.
    const running = rowOf('Susun spesifikasi')
    expect(running.querySelector('.ny-row-agent')?.getAttribute('title')).toBe('Agent: Coder')
    expect(running.querySelector('.ny-row-prio')?.getAttribute('data-level')).toBe('low')
    expect(rowOf('Riset prospek').querySelector('.ny-row-lock svg')).not.toBeNull()
    expect(document.querySelectorAll('.ny-row[tabindex="0"]')).toHaveLength(1)
  })

  it('shows the checklist badge, green once every item is done', async () => {
    await mount(OWNER)
    expect(rowOf('Naskah video').querySelector('.ny-row-check')?.textContent).toBe('1/3')
    expect(rowOf('Naskah video').querySelector('.ny-row-check')?.hasAttribute('data-full')).toBe(false)
    await act(async () => { doneToggle().click() })
    const done = rowOf('Laporan mingguan').querySelector('.ny-row-check')!
    expect(done.textContent).toBe('2/2')
    expect(done.getAttribute('data-full')).toBe('true')
    expect(done.getAttribute('data-tone')).toBe('success')
  })
})

describe('Tugas Saya: filters', () => {
  it('opens Filter with "F": Prioritas and Status, applied at once with "shown / total" counts and chips', async () => {
    await mount(OWNER)
    await press('f')
    const panel = document.querySelector('[aria-label="Filter Tugas Saya"]')!
    expect([...panel.querySelectorAll('legend')].map((node) => node.textContent)).toEqual(['Prioritas', 'Status'])
    expect([...panel.querySelectorAll('fieldset')[0]!.querySelectorAll('.ny-check-text')].map((node) => node.textContent)).toEqual(['P3 · Tinggi', 'P2 · Sedang', 'P1 · Rendah', 'Tanpa prioritas'])
    expect(panel.textContent).not.toContain('PIC')
    await act(async () => { panel.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click() })
    expect(groups()).toEqual(['Tertahan', 'Perlu Review', 'Sedang Berjalan & Antrean']) // nothing left in Selesai
    expect(counters()).toEqual(['1 / 2', '1 / 3', '1 / 2'])
    expect(text()).toContain('1 dari 2 tugas ditampilkan')
    expect([...document.querySelectorAll('.ny-chip-remove')].map((chip) => chip.getAttribute('aria-label'))).toEqual(['Hapus filter Prioritas P3 · Tinggi'])
    await act(async () => { panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await settle()
    const reset = [...document.querySelectorAll<HTMLButtonElement>('.ny-board-meta button')].find((button) => button.textContent === 'Reset semua')!
    await act(async () => { reset.click() })
    expect(counters()).toEqual(['2', '3', '2', '1'])
    expect(document.querySelector('.ny-board-meta')).toBeNull()
  })

  it('narrows by internal status', async () => {
    await mount(OWNER)
    await press('f')
    const status = [...document.querySelectorAll<HTMLLabelElement>('[aria-label="Filter Tugas Saya"] fieldset:nth-of-type(2) label')].find((label) => label.textContent === 'Dikerjakan')!
    await act(async () => { status.querySelector('input')!.click() })
    expect(groups()).toEqual(['Sedang Berjalan & Antrean'])
    expect(titlesIn('active')).toEqual(['Susun spesifikasi'])
  })

  it('focuses search with "/" and says when nothing matches, with "Reset filter"', async () => {
    await mount(OWNER)
    await press('/')
    expect(document.activeElement?.id).toBe('ny-my-search')
    await typeSearch('tidak ada yang seperti ini')
    expect(document.querySelector('.ny-list-empty')?.textContent).toContain('Tidak ada tugas yang cocok dengan filter saat ini.')
    const reset = [...document.querySelectorAll<HTMLButtonElement>('.ny-list-empty button')].find((button) => button.textContent === 'Reset filter')!
    await act(async () => { reset.click() })
    expect(groups()).toHaveLength(4)
  })
})

describe('Tugas Saya: keyboard and the detail drawer', () => {
  it('walks the rows with ArrowUp/ArrowDown across groups', async () => {
    await mount(OWNER)
    const first = rowOf('Tagihan tertahan')
    await act(async () => { first.focus() })
    await keyOn(first, 'ArrowDown')
    expect(document.activeElement).toBe(rowOf('Crawler tertahan'))
    await keyOn(rowOf('Crawler tertahan'), 'ArrowDown')
    expect(document.activeElement).toBe(rowOf('Naskah video')) // into Perlu Review
    await keyOn(rowOf('Naskah video'), 'ArrowUp')
    expect(document.activeElement).toBe(rowOf('Crawler tertahan'))
  })

  it('opens the TaskDetailDrawer with the card link; Escape closes it back to #/my-tasks and the row', async () => {
    await mount(OWNER)
    const row = rowOf('Naskah video')
    await act(async () => { row.focus() })
    await act(async () => { row.click() }) // a button: Enter and Space click it
    await settle()
    expect(drawer()?.getAttribute('aria-modal')).toBe('true')
    expect(window.location.hash).toBe('#/my-tasks/default/t_r2')
    await act(async () => { drawer()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await settle()
    expect(drawer()).toBeNull()
    expect(window.location.hash).toBe('#/my-tasks')
    expect(document.activeElement).toBe(row)
  })

  it('closes with the X, focus back on the row', async () => {
    await mount(OWNER)
    const row = rowOf('Kampanye Ramadan')
    await act(async () => { row.focus() })
    await act(async () => { row.click() })
    await settle()
    await act(async () => { drawer()!.querySelector<HTMLButtonElement>('[aria-label="Tutup detail Kampanye Ramadan"]')!.click() })
    await settle()
    expect(drawer()).toBeNull()
    expect(document.activeElement).toBe(row)
  })

  it('closes on a click on the backdrop, focus back on the row', async () => {
    await mount(OWNER)
    const row = rowOf('Riset prospek')
    await act(async () => { row.focus() })
    await act(async () => { row.click() })
    await settle()
    // Radix defers an outside press to the click that follows it (G-68).
    const overlay = document.querySelector('.ny-dialog-overlay')!
    await act(async () => { overlay.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); overlay.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    await settle()
    expect(drawer()).toBeNull()
    expect(window.location.hash).toBe('#/my-tasks')
    expect(document.activeElement).toBe(row)
  })

  it('opens a WhatsApp deep link straight away, also for a card no longer waiting on me', async () => {
    window.history.replaceState(null, '', '#/my-tasks/default/t_r1')
    await mount(OWNER)
    expect(drawer()?.textContent).toContain('Proposal Toko Maju')
    act(() => root!.unmount()); root = undefined
    window.history.replaceState(null, '', '#/my-tasks/default/t_gone')
    await mount(OWNER)
    expect(drawer()?.textContent).toContain('#t_gone')
  })

  it('deletes a done card from the drawer (Owner, Admin): closes it, says so, reads the lists again, focus on a row still there', async () => {
    const ADMIN = { ...OWNER, can: { ...OWNER.can, archive: true, delete: true } } as Me
    const deletes: string[] = []
    const reads = { tasks: 0, cards: 0, inbox: 0 }
    await mount(ADMIN, { answer: (path, init) => {
      if (init?.method === 'DELETE') { deletes.push(path); return json({ ok: true }) }
      if (path === 'tasks' || path === 'cards' || path === 'inbox') reads[path] += 1
      if (path === 'tasks' && deletes.length) return json({ tasks: { availability: 'available', data: TASKS.filter((task) => task.id !== 't_done') }, boards: BOARDS, fetchedAt: '2026-12-15T03:05:00.000Z' })
      return undefined
    } })
    await act(async () => { doneToggle().click() })
    const row = rowOf('Laporan mingguan')
    await act(async () => { row.focus() })
    await act(async () => { row.click() })
    await settle()
    expect(window.location.hash).toBe('#/my-tasks/default/t_done')
    const remove = drawer()!.querySelector<HTMLButtonElement>('.ny-delete-card')!
    expect(remove.getAttribute('aria-label')).toBe('Hapus kartu permanen')
    await act(async () => { remove.click() })
    await settle()
    const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"].ny-confirm')].find((node) => node.textContent?.includes('Hapus kartu ini permanen?'))!
    expect(dialog.querySelector('.ny-confirm-card-title')?.textContent).toBe('Laporan mingguan')
    expect(dialog.textContent).toContain('tanpa masuk ke kolom Arsip')
    const before = { ...reads }
    await act(async () => { [...dialog.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Hapus permanen')!.click() })
    await settle()
    await settle()
    expect(deletes).toEqual(['tasks/t_done'])
    expect(drawer()).toBeNull()
    expect(window.location.hash).toBe('#/my-tasks')
    expect(document.querySelector('.ny-mytasks > .ny-board-notice')?.textContent).toBe('Kartu "Laporan mingguan" dihapus permanen.')
    expect(document.querySelector('.ny-mytasks [role="status"]')?.textContent).toBe('Kartu "Laporan mingguan" dihapus permanen.')
    expect([reads.tasks > before.tasks, reads.cards > before.cards, reads.inbox > before.inbox]).toEqual([true, true, true])
    expect(titlesIn('done')).toEqual([])
    // It was the last row: focus goes to the one before it, never to a row that is gone.
    expect(document.activeElement).toBe(rowOf('Riset prospek'))
  })

  it('after a deletion from a link, focuses the first row on screen, else the search box', async () => {
    const ADMIN = { ...OWNER, can: { ...OWNER.can, archive: true, delete: true } } as Me
    const deleteFromLink = async (tasks: Task[]) => {
      let deleted = false
      await mount(ADMIN, { tasks, inbox: [], answer: (path, init) => {
        if (init?.method === 'DELETE') { deleted = true; return json({ ok: true }) }
        if (path === 'tasks' && deleted) return json({ tasks: { availability: 'available', data: tasks.filter((task) => task.id !== 't_done') }, boards: BOARDS, fetchedAt: '2026-12-15T03:05:00.000Z' })
        return undefined
      } })
      // Opened from its WhatsApp link, with Selesai folded: no row of it is on screen.
      window.history.replaceState(null, '', '#/my-tasks/default/t_done')
      await act(async () => { window.dispatchEvent(new HashChangeEvent('hashchange')) })
      await settle()
      await act(async () => { drawer()!.querySelector<HTMLButtonElement>('.ny-delete-card')!.click() })
      await settle()
      const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((node) => node.textContent?.includes('permanen?'))!
      await act(async () => { [...dialog.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Hapus permanen')!.click() })
      await settle()
      expect(deleted).toBe(true)
      expect(drawer()).toBeNull()
    }
    await deleteFromLink(TASKS.filter((task) => task.id === 't_done' || task.id === 't_b1'))
    expect(document.activeElement).toBe(rowOf('Crawler tertahan'))
    act(() => root!.unmount()); root = undefined
    document.body.replaceChildren()
    await deleteFromLink(TASKS.filter((task) => task.id === 't_done'))
    expect(document.querySelector('.ny-row')).toBeNull()
    expect(document.activeElement?.id).toBe('ny-my-search')
  })
})

describe('Tugas Saya: roles and states', () => {
  it('gives Owner/Admin/PM "Instruksi Baru", the FAB and "N"', async () => {
    await mount(OWNER)
    expect(toolbarButton('Instruksi Baru')?.querySelector('svg')).not.toBeNull()
    expect(document.querySelector('.ny-fab')).not.toBeNull()
    await press('n')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Apa yang perlu dikerjakan tim AI?')
  })

  it('renders no create path at all for an Employee, and lists every task the server sent', async () => {
    await mount(EMPLOYEE, { tasks: [TASKS[0]!, TASKS[8]!] })
    expect(text()).not.toContain('Instruksi Baru')
    expect(document.querySelector('.ny-fab')).toBeNull()
    expect(document.querySelectorAll('[aria-label="Buat instruksi baru"]')).toHaveLength(0)
    await press('n')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(titlesIn('blocked')).toEqual(['Crawler tertahan'])
    expect(titlesIn('active')).toEqual(['Desain banner Ayu'])
  })

  it('says when nothing is mine at all, with a first-instruction button only for non-Employees', async () => {
    await mount(EMPLOYEE, { tasks: [], inbox: [] })
    expect(text()).toContain('Belum ada tugas untuk Anda saat ini.')
    expect(text()).not.toContain('Buat Instruksi Pertama')
    act(() => root!.unmount()); root = undefined
    await mount(OWNER, { tasks: [], inbox: [] })
    expect(text()).toContain('Belum ada tugas untuk Anda saat ini.')
    expect([...document.querySelectorAll('button')].some((button) => button.textContent === 'Buat Instruksi Pertama')).toBe(true)
  })

  it('shows an error panel with "Coba lagi" in the list when the first load fails', async () => {
    await mount(OWNER, { fail: true })
    const alert = document.querySelector('.ny-mytasks [role="alert"]')!
    expect(alert.textContent).toContain('Tugas Anda belum bisa dimuat')
    expect(alert.textContent).toContain('Hermes sedang sibuk.')
    expect([...alert.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Coba lagi'])
    expect(document.querySelector('.ny-row')).toBeNull()
  })
})
