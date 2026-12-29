// @vitest-environment happy-dom
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { NAYA_VIEWS } from '@repo/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavDrawer } from '../../design/shell.tsx'
import { canOpen, navigation, type Views } from '../../routes.ts'
import { Radar } from '../Radar.tsx'
import type { RadarJob, RadarList } from './radar-model.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const job = (over: Partial<RadarJob> & Pick<RadarJob, 'id' | 'title'>): RadarJob => ({
  source: 'himalayas', sourceLabel: 'Himalayas', category: 'uiux', company: 'Nusantara Labs', location: 'Indonesia', salary: null, jobType: 'full-time', tags: [],
  url: `https://jobs.example.com/${over.id}`, summary: null, postedAt: '2026-12-27T00:00:00.000Z', fetchedAt: '2026-12-27T00:00:00.000Z', isActive: true,
  saved: false, applied: false, note: null, markedByName: null, markedAt: null, ...over,
})
const SOURCES = [
  { id: 'greenhouse', label: 'Greenhouse', homepage: 'https://www.greenhouse.com' },
  { id: 'himalayas', label: 'Himalayas', homepage: 'https://himalayas.app' },
  { id: 'jobicy', label: 'Jobicy', homepage: 'https://jobicy.com' },
]
const seed = (): RadarJob[] => [
  job({ id: 'a', title: 'Senior Product Designer', tags: ['Figma', 'Design System'], summary: 'Design mobile apps.\nWork with PMs.', salary: 'USD 4.000 per bulan' }),
  job({ id: 'b', title: 'Frontend Engineer', category: 'developer', company: 'GitLab', source: 'greenhouse', sourceLabel: 'Greenhouse', postedAt: '2026-12-26T00:00:00.000Z', saved: true, markedByName: 'Raka Pratama', markedAt: '2026-12-27T00:00:00.000Z' }),
  job({ id: 'c', title: 'Backend Engineer (Go)', category: 'developer', company: 'Kopi Digital', source: 'jobicy', sourceLabel: 'Jobicy', postedAt: '2026-12-25T00:00:00.000Z', applied: true, note: 'Sudah dilamar Raka lewat portofolio B.', markedByName: 'Raka Pratama', markedAt: '2026-12-27T00:00:00.000Z' }),
  job({ id: 'd', title: 'UX Researcher', company: 'Old Co', postedAt: '2026-11-20T00:00:00.000Z', isActive: false, saved: true, markedByName: 'Nadia Putri', markedAt: '2026-12-01T00:00:00.000Z' }),
]

let jobs: RadarJob[] = []
let calls: { method: string; path: string; query: URLSearchParams; body?: Record<string, unknown> }[] = []
let root: Root | undefined
let failList = 0
let refreshStatus = 200
let held: { resolve: () => void } | null = null
let holdNext: 'list' | 'mark' | 'refresh' | null = null
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

/** GET /naya/radar as the API answers it, over `jobs`. */
function listOf(query: URLSearchParams): RadarList {
  const category = query.get('category') ?? 'all'
  const mark = query.get('mark') ?? 'all'
  const source = query.get('source')
  const words = (query.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (row: RadarJob) => (!source || row.source === source) && words.every((word) => `${row.title} ${row.company} ${row.tags.join(' ')}`.toLowerCase().includes(word))
  const inMark = (row: RadarJob, value: string) => (value === 'saved' ? row.saved : value === 'applied' ? row.applied : row.isActive)
  const inCategory = (row: RadarJob, value: string) => value === 'all' || row.category === value
  const base = jobs.filter(matches)
  const shown = base.filter((row) => inMark(row, mark) && inCategory(row, category)).sort((x, y) => (y.postedAt ?? '').localeCompare(x.postedAt ?? ''))
  const limit = Number(query.get('limit') ?? 30)
  const offset = Number(query.get('offset') ?? 0)
  return {
    jobs: shown.slice(offset, offset + limit),
    total: shown.length,
    offset,
    limit,
    nextOffset: offset + limit < shown.length ? offset + limit : null,
    counts: {
      category: { all: base.filter((row) => inMark(row, mark)).length, uiux: base.filter((row) => inMark(row, mark) && row.category === 'uiux').length, developer: base.filter((row) => inMark(row, mark) && row.category === 'developer').length },
      mark: { all: base.filter((row) => row.isActive && inCategory(row, category)).length, saved: base.filter((row) => row.saved && inCategory(row, category)).length, applied: base.filter((row) => row.applied && inCategory(row, category)).length },
    },
    sources: SOURCES.map((item) => ({ ...item, count: jobs.filter((row) => row.isActive && row.source === item.id).length, lastSuccessAt: '2026-12-28T02:00:00.000Z', error: null })),
    lastSyncedAt: '2026-12-28T02:00:00.000Z',
    refreshAvailableAt: null,
    fetchedAt: '2026-12-28T03:00:00.000Z',
  }
}

const hold = () => new Promise<void>((resolve) => { held = { resolve } })

async function mount() {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const [pathPart, search = ''] = url.replace(/^.*\/naya\//, '').split('?')
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) as Record<string, unknown> : undefined
    calls.push({ method, path: pathPart!, query: new URLSearchParams(search), body })
    if (method === 'GET' && pathPart === 'radar') {
      if (holdNext === 'list') { holdNext = null; await hold() }
      if (failList > 0) { failList--; return json({ error: 'Database sedang sibuk.' }, 500) }
      return json(listOf(new URLSearchParams(search)))
    }
    if (method === 'POST' && pathPart === 'radar/refresh') {
      if (holdNext === 'refresh') { holdNext = null; await hold() }
      if (refreshStatus === 429) return json({ error: 'Radar baru saja disinkronkan. Coba lagi dalam 4 menit.', retryAfterSeconds: 230 }, 429)
      jobs = [job({ id: 'n', title: 'Mobile Developer', category: 'developer', postedAt: '2026-12-28T01:00:00.000Z' }), ...jobs]
      return json({ ok: true, report: { inserted: 1, sources: [{ status: 'ok' }, { status: 'error' }] } })
    }
    const markId = /^radar\/([^/]+)\/mark$/.exec(pathPart!)?.[1]
    if (method === 'PUT' && markId) {
      if (holdNext === 'mark') { holdNext = null; await hold() }
      const row = jobs.find((item) => item.id === markId)!
      Object.assign(row, body, { markedByName: 'Owner', markedAt: '2026-12-28T03:00:00.000Z' })
      if (body && 'note' in body) row.note = (body.note as string | null) || null
      return json({ id: row.id, saved: row.saved, applied: row.applied, note: row.note, markedByName: row.markedByName, markedAt: row.markedAt })
    }
    return json({ error: 'Tidak dikenal.' }, 404)
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root!.render(<Radar/>) })
  await settle()
  return host
}
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }
const release = async () => { const current = held; held = null; await act(async () => { current?.resolve() }); await settle() }
const pause = async (ms: number) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) }); await settle() }

beforeEach(() => {
  jobs = seed()
  calls = []
  failList = 0
  refreshStatus = 200
  held = null
  holdNext = null
  window.localStorage.clear()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0))
})
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

const text = () => document.body.textContent ?? ''
const rows = () => [...document.querySelectorAll<HTMLElement>('.ny-radar-row:not(.ny-radar-row--skeleton)')]
const titles = () => rows().map((item) => item.querySelector('.ny-radar-row-title')?.textContent)
const row = (title: string) => rows().find((item) => item.querySelector('.ny-radar-row-title')?.textContent === title)!
const buttonIn = (scope: ParentNode, label: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim().startsWith(label))
const category = (label: string) => buttonIn(document.querySelector('[role="group"][aria-label="Kategori"]')!, label)!
const countOf = (element: Element) => element.querySelector('.ny-tab-count')?.textContent
const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const tab = (name: string) => tabs().find((node) => node.textContent?.startsWith(name))!
/** Radix Tabs select on mousedown (left button), not on click. */
const pickTab = async (name: string) => { await act(async () => { tab(name).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })) }); await settle() }
const panel = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const sheet = () => document.querySelector<HTMLElement>('.ny-modal[data-variant="sheet"]')
const click = async (element: HTMLElement | undefined | null) => { expect(element).toBeTruthy(); await act(async () => { element!.click() }); await settle() }
const escape = async (target: HTMLElement) => { await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) }); await settle() }
const clickBackdrop = async () => {
  const overlay = document.querySelector('.ny-dialog-overlay')!
  await act(async () => { overlay.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); overlay.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await settle()
}
const openRow = async (title: string) => {
  const opener = row(title).querySelector<HTMLButtonElement>('.ny-radar-row-open')!
  opener.focus()
  await click(opener)
  return opener
}
const lastGet = () => calls.filter((call) => call.method === 'GET').at(-1)!
const lastPut = () => calls.filter((call) => call.method === 'PUT').at(-1)!
const status = () => document.querySelector('[role="status"][aria-live="polite"]')?.textContent ?? ''

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}

describe('menu and access', () => {
  const seeOf = (role: string): Views => Object.fromEntries(Object.entries(NAYA_VIEWS).map(([view, roles]) => [view, (roles as readonly string[]).includes(role)])) as Views

  it('Job Radar follows Job Analyzer: Owner, Admin and PM see it, an Employee does not', () => {
    for (const role of ['Owner', 'Admin', 'PM', 'Employee']) {
      const see = seeOf(role)
      expect([role, canOpen('Radar', see)]).toEqual([role, canOpen('Jobs', see)])
      expect(canOpen('Radar', see)).toBe(role !== 'Employee')
      const markup = renderToStaticMarkup(<NavDrawer open drawerRef={createRef()} pages={navigation.filter((page) => canOpen(page, see))} current="Office" onNavigate={() => {}} onClose={() => {}}/>)
      expect(markup.includes('<span>Job Radar</span>')).toBe(role !== 'Employee')
      if (role !== 'Employee') expect(markup).toContain('href="#/radar"')
    }
  })
})

// Each case mounts the whole page with Radix (tabs, select, tooltip, dialog); a cold first mount on a busy
// machine can be slow, and a timed-out act() would break every later case, so the cases get more room.
describe('Job Radar page', { timeout: 20_000 }, () => {
  it('lays out like Job Analyzer: hidden h1, view tabs with counts, one toolbar, the list head and its sync line', async () => {
    await mount()
    expect([...document.querySelectorAll('h1')].map((node) => [node.textContent, node.className])).toEqual([['Remote Job Radar', 'ny-sr-only']])
    expect(document.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Status penanda')
    expect(tabs().map((node) => node.firstChild?.textContent)).toEqual(['Semua lowongan', 'Ditandai', 'Dilamar'])
    expect(tabs().map(countOf)).toEqual(['3', '2', '1'])
    expect(tab('Semua lowongan').getAttribute('aria-selected')).toBe('true')
    expect(document.getElementById(tab('Semua lowongan').getAttribute('aria-controls')!)?.getAttribute('role')).toBe('tabpanel')
    const bar = document.querySelector('.ny-pagebar')!
    expect(bar.querySelector('[role="group"][aria-label="Kategori"]')).not.toBeNull()
    const source = bar.querySelector<HTMLButtonElement>('[role="combobox"][aria-label="Sumber"]')!
    expect(source.textContent).toContain('Semua sumber')
    expect((bar.querySelector('#ny-radar-search') as HTMLInputElement).placeholder).toBe('Cari judul, perusahaan, tag…')
    expect(buttonIn(bar, 'Segarkan')?.querySelector('svg')).not.toBeNull()
    const results = panel().querySelector('.ny-radar-results')!
    expect(results.querySelector('h2#ny-radar-list-title')?.textContent).toBe('Daftar lowongan')
    expect(results.querySelector('.ny-radar-sync')?.textContent).toMatch(/^Terakhir disinkronkan /)
    expect(document.querySelector('.ny-page--radar')!.textContent).not.toMatch(/[⚠☑🔒↻☾☀○✓✕×▦↗★☆]/u)
  })

  it('shows skeleton rows first, then the active openings with counts, monograms and no external image', async () => {
    holdNext = 'list'
    await mount()
    expect(document.querySelectorAll('.ny-radar-row--skeleton').length).toBeGreaterThan(0)
    expect(document.querySelector('.ny-radar-results')?.getAttribute('aria-busy')).toBe('true')
    expect(status()).toBe('Memuat lowongan…')
    await release()
    expect(document.querySelector('.ny-radar-results')?.getAttribute('aria-busy')).toBeNull()
    expect(titles()).toEqual(['Senior Product Designer', 'Frontend Engineer', 'Backend Engineer (Go)'])
    expect(countOf(category('Semua'))).toBe('3')
    expect(countOf(category('UI/UX'))).toBe('1')
    expect(countOf(category('Developer'))).toBe('2')
    expect(countOf(tab('Ditandai'))).toBe('2')
    expect(countOf(tab('Dilamar'))).toBe('1')
    expect(row('Senior Product Designer').querySelector('.ny-radar-monogram')?.textContent).toBe('NL')
    expect(row('Senior Product Designer').querySelector('.ny-radar-row-meta')?.textContent).toContain('Nusantara Labs · Remote · Indonesia · USD 4.000 per bulan · Himalayas')
    expect(row('Senior Product Designer').querySelector('.ny-radar-row-badges')?.textContent).toBe('UI/UX')
    expect(row('Frontend Engineer').textContent).toContain('Ditandai oleh Raka Pratama')
    expect(row('Backend Engineer (Go)').textContent).toContain('Dilamar oleh Raka Pratama')
    expect(row('Backend Engineer (Go)').querySelector('.ny-radar-row-badges')?.textContent).toBe('DeveloperCatatan')
    // The row body is one button whose name says everything the row shows.
    const name = row('Frontend Engineer').querySelector('.ny-radar-row-open')!.getAttribute('aria-label')!
    expect(name.startsWith('Frontend Engineer. GitLab, ')).toBe(true)
    expect(name).toContain('Developer. Sumber Greenhouse.')
    expect(name).toContain('Ditandai oleh Raka Pratama.')
    expect(name.endsWith('Buka detail lowongan.')).toBe(true)
    expect(document.querySelectorAll('img').length).toBe(0)
    expect(text()).toContain('Terakhir disinkronkan')
    const open = row('Senior Product Designer').querySelector<HTMLAnchorElement>('a.ny-radar-open')!
    expect(open.getAttribute('href')).toBe('https://jobs.example.com/a')
    expect(open.getAttribute('target')).toBe('_blank')
    expect(open.getAttribute('rel')).toBe('noopener noreferrer')
    expect(open.getAttribute('aria-label')).toBe('Buka lowongan Senior Product Designer di Himalayas (tab baru)')
    expect(window.localStorage.length).toBe(0)
  })

  it('filters UI/UX, Developer, Ditandai (inactive ones included) and Dilamar; the view tabs follow the arrow keys', async () => {
    await mount()
    await click(category('UI/UX'))
    expect(lastGet().query.get('category')).toBe('uiux')
    expect(titles()).toEqual(['Senior Product Designer'])
    await click(category('Developer'))
    expect(titles()).toEqual(['Frontend Engineer', 'Backend Engineer (Go)'])
    expect(category('Developer').getAttribute('aria-pressed')).toBe('true')
    expect(category('UI/UX').getAttribute('aria-pressed')).toBe('false')
    await click(category('Semua'))

    await act(async () => { tab('Semua lowongan').focus() })
    await act(async () => { tab('Semua lowongan').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    await settle()
    expect(document.activeElement).toBe(tab('Ditandai'))
    expect(tab('Ditandai').getAttribute('aria-selected')).toBe('true')
    expect(lastGet().query.get('mark')).toBe('saved')
    expect(titles()).toEqual(['Frontend Engineer', 'UX Researcher'])
    expect(row('UX Researcher').textContent).toContain('Tidak aktif di sumber')
    expect(row('UX Researcher').getAttribute('data-inactive')).toBe('true')
    expect(row('Frontend Engineer').hasAttribute('data-inactive')).toBe(false)

    await pickTab('Dilamar')
    expect(tab('Dilamar').getAttribute('aria-selected')).toBe('true')
    expect(lastGet().query.get('mark')).toBe('applied')
    expect(titles()).toEqual(['Backend Engineer (Go)'])
    expect(panel().querySelectorAll('.ny-radar-results')).toHaveLength(1)
    expect(window.localStorage.length).toBe(0)
    expect(window.location.hash).toBe('')
  })

  it('searches title, company and tags after a pause in typing ("/" focuses it); an empty result offers a reset', async () => {
    await mount()
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })) })
    const input = document.querySelector<HTMLInputElement>('#ny-radar-search')!
    expect(document.activeElement).toBe(input)
    await type(input, 'figma')
    await pause(350)
    expect(lastGet().query.get('q')).toBe('figma')
    expect(titles()).toEqual(['Senior Product Designer'])
    await type(input, 'kopi')
    await pause(350)
    expect(titles()).toEqual(['Backend Engineer (Go)'])
    await type(input, 'zzz')
    await pause(350)
    expect(rows()).toHaveLength(0)
    const empty = panel().querySelector('.ny-list-empty')!
    expect(empty.textContent).toContain('Tidak ada lowongan yang cocok')
    expect(empty.textContent).toContain('"zzz"')
    await click(buttonIn(empty, 'Reset filter'))
    await pause(350)
    expect(input.value).toBe('')
    expect(titles()).toHaveLength(3)
  })

  it('Tandai spins only on that button, keeps its size; the row\'s other action waits, other rows stay usable', async () => {
    await mount()
    holdNext = 'mark'
    const target = row('Senior Product Designer')
    const save = buttonIn(target, 'Tandai')!
    expect(save.getAttribute('aria-label')).toBe('Tandai Senior Product Designer untuk tim')
    expect(save.getAttribute('aria-pressed')).toBe('false')
    await act(async () => { save.click() })
    await settle()
    expect(save.getAttribute('aria-busy')).toBe('true')
    expect(save.disabled).toBe(true)
    // The spinner takes the icon's place; the label stays, so the button keeps its width.
    expect(save.getAttribute('data-loading')).toBe('icon')
    expect(save.querySelector('.ny-btn-spinner')).not.toBeNull()
    expect(save.querySelector(':scope > span:not(.ny-sr-only)')?.textContent).toBe('Tandai')
    expect(save.textContent).toContain('Menyimpan…')
    expect(buttonIn(target, 'Dilamar')!.disabled).toBe(true)
    expect(buttonIn(target, 'Dilamar')!.getAttribute('aria-busy')).toBeNull()
    expect(buttonIn(row('Frontend Engineer'), 'Tandai')!.disabled).toBe(false)
    expect(buttonIn(row('Frontend Engineer'), 'Dilamar')!.disabled).toBe(false)
    await release()
    expect(lastPut()).toMatchObject({ path: 'radar/a/mark', body: { saved: true } })
    const after = buttonIn(row('Senior Product Designer'), 'Tandai')!
    expect(after.getAttribute('aria-pressed')).toBe('true')
    expect(after.getAttribute('aria-busy')).toBeNull()
    expect(row('Senior Product Designer').getAttribute('data-marked')).toBe('true')
    expect(row('Senior Product Designer').textContent).toContain('Ditandai oleh Owner')
    expect(countOf(tab('Ditandai'))).toBe('3')
  })

  it('Dilamar toggles; a row opens the detail sheet (summary, facts, tags) and focus goes back to the row', async () => {
    await mount()
    await click(buttonIn(row('Frontend Engineer'), 'Dilamar'))
    expect(lastPut()).toMatchObject({ path: 'radar/b/mark', body: { applied: true } })
    expect(buttonIn(row('Frontend Engineer'), 'Dilamar')!.getAttribute('aria-pressed')).toBe('true')
    expect(status()).toContain('dicatat sudah dilamar')

    // An unmarked opening: the sheet with everything the source gave, no note editor.
    const opener = await openRow('Senior Product Designer')
    const box = sheet()!
    expect(box.getAttribute('aria-modal')).toBe('true')
    expect(box.classList.contains('ny-job-sheet')).toBe(true)
    expect(box.classList.contains('ny-radar-sheet')).toBe(true)
    expect(box.querySelector('.ny-modal-title')?.textContent).toBe('Senior Product Designer')
    expect(box.querySelector('.ny-crumb')?.textContent).toBe('Nusantara Labs · Himalayas')
    expect([...box.querySelectorAll('.ny-job-head-badges .ny-badge')].map((node) => node.textContent)).toEqual(['UI/UX', 'Penuh waktu'])
    const url = box.querySelector<HTMLAnchorElement>('a.ny-job-url')!
    expect(url.textContent).toBe('Buka lowongan di Himalayas (tab baru)')
    expect([url.getAttribute('href'), url.getAttribute('target'), url.getAttribute('rel')]).toEqual(['https://jobs.example.com/a', '_blank', 'noopener noreferrer'])
    expect(box.querySelector('.ny-job-facts')!.textContent).toContain('PerusahaanNusantara Labs')
    expect(box.querySelector('.ny-job-facts')!.textContent).toContain('GajiUSD 4.000 per bulan')
    expect(box.querySelector('.ny-job-facts')!.textContent).toContain('SumberHimalayas')
    expect(box.querySelector('.ny-radar-summary')?.textContent).toBe('Design mobile apps.\nWork with PMs.')
    expect([...box.querySelectorAll('.ny-radar-tags li')].map((node) => node.textContent)).toEqual(['Figma', 'Design System'])
    expect([...box.querySelectorAll('h3')].map((node) => node.textContent)).toEqual(['Ringkasan', 'Tag', 'Catatan tim'])
    expect(box.querySelector('.ny-drawer-rail .ny-job-tracking')).not.toBeNull()
    expect(box.querySelector('textarea')).toBeNull()
    expect(box.textContent).toContain('Tandai lowongan atau catat sebagai dilamar')
    expect(box.querySelectorAll('img')).toHaveLength(0)
    await escape(box)
    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(opener)

    // An opening without a summary or a salary says so.
    jobs.find((item) => item.id === 'b')!.summary = null
    await openRow('Frontend Engineer')
    expect(sheet()!.textContent).toContain('Sumber tidak menyertakan ringkasan.')
    expect(sheet()!.querySelector('.ny-job-facts dd[data-empty]')?.textContent).toBe('tidak disebutkan')
    await escape(sheet()!)
  })

  it('a marked opening keeps a team note in the sheet; a half-written note keeps the sheet open', async () => {
    await mount()
    await openRow('Backend Engineer (Go)')
    const note = sheet()!.querySelector('textarea')!
    expect(note.value).toBe('Sudah dilamar Raka lewat portofolio B.')
    expect(sheet()!.querySelector('.ny-job-tracking')!.textContent).toContain('Dilamar oleh Raka Pratama')
    const saveNote = buttonIn(sheet()!, 'Simpan catatan')!
    expect(saveNote.disabled).toBe(true)
    await type(note, 'Follow up 3 Januari.')
    expect(sheet()!.textContent).toContain('Belum disimpan')
    expect(buttonIn(sheet()!, 'Simpan catatan')!.disabled).toBe(false)
    await clickBackdrop()
    expect(sheet()).not.toBeNull()

    holdNext = 'mark'
    await act(async () => { buttonIn(sheet()!, 'Simpan catatan')!.click() })
    await settle()
    expect(buttonIn(sheet()!, 'Simpan catatan')!.getAttribute('aria-busy')).toBe('true')
    expect(sheet()!.querySelector('textarea')!.readOnly).toBe(true)
    expect(buttonIn(sheet()!, 'Tandai')!.disabled).toBe(true)
    expect(buttonIn(row('Backend Engineer (Go)'), 'Tandai')!.disabled).toBe(true)
    expect(buttonIn(row('Frontend Engineer'), 'Tandai')!.disabled).toBe(false)
    await release()
    expect(lastPut()).toMatchObject({ path: 'radar/c/mark', body: { note: 'Follow up 3 Januari.' } })
    expect(sheet()!.querySelector('textarea')!.value).toBe('Follow up 3 Januari.')
    expect(sheet()!.textContent).not.toContain('Belum disimpan')
    expect(status()).toBe('Catatan untuk Backend Engineer (Go) disimpan.')
    await escape(sheet()!)
    expect(sheet()).toBeNull()
  })

  it('the sheet marks the opening too, and stays open when a mark drops it from the Ditandai view', async () => {
    await mount()
    await openRow('Senior Product Designer')
    holdNext = 'mark'
    await act(async () => { buttonIn(sheet()!, 'Tandai')!.click() })
    await settle()
    expect(buttonIn(sheet()!, 'Tandai')!.getAttribute('aria-busy')).toBe('true')
    expect(buttonIn(sheet()!, 'Dilamar')!.disabled).toBe(true)
    expect(buttonIn(row('Senior Product Designer'), 'Tandai')!.getAttribute('aria-busy')).toBe('true')
    await release()
    expect(lastPut()).toMatchObject({ path: 'radar/a/mark', body: { saved: true } })
    expect(buttonIn(sheet()!, 'Tandai')!.getAttribute('aria-pressed')).toBe('true')
    expect(sheet()!.textContent).toContain('Ditandai oleh Owner')
    // Marked now, so the team may leave a note.
    expect(sheet()!.querySelector('textarea')?.value).toBe('')
    await escape(sheet()!)

    await pickTab('Ditandai')
    expect(titles()).toEqual(['Senior Product Designer', 'Frontend Engineer', 'UX Researcher'])
    await openRow('Frontend Engineer')
    await click(buttonIn(sheet()!, 'Tandai'))
    expect(lastPut()).toMatchObject({ path: 'radar/b/mark', body: { saved: false } })
    expect(titles()).toEqual(['Senior Product Designer', 'UX Researcher'])
    expect(sheet()!.querySelector('.ny-modal-title')?.textContent).toBe('Frontend Engineer')
    expect(buttonIn(sheet()!, 'Tandai')!.getAttribute('aria-pressed')).toBe('false')
    expect(sheet()!.textContent).toContain('Tandai lowongan atau catat sebagai dilamar')
    await escape(sheet()!)
    expect(sheet()).toBeNull()
  })

  it('a failed mark shows its error on that row only', async () => {
    await mount()
    vi.mocked(fetch).mockImplementationOnce(async () => json({ error: 'Lowongan tidak ditemukan.' }, 404))
    await click(buttonIn(row('Frontend Engineer'), 'Tandai'))
    expect(row('Frontend Engineer').querySelector('.ny-radar-error[role="alert"]')?.textContent).toContain('Lowongan tidak ditemukan.')
    expect(row('Senior Product Designer').querySelector('[role="alert"]')).toBeNull()
    expect(buttonIn(row('Frontend Engineer'), 'Tandai')!.getAttribute('aria-pressed')).toBe('true')
    expect(buttonIn(row('Frontend Engineer'), 'Tandai')!.disabled).toBe(false)
  })

  it('Segarkan spins while it syncs, then says how it went in the sync line, or asks to wait when it is too soon', async () => {
    await mount()
    const refresh = buttonIn(document.body, 'Segarkan')!
    holdNext = 'refresh'
    await act(async () => { refresh.click() })
    await settle()
    expect(refresh.getAttribute('aria-busy')).toBe('true')
    expect(refresh.getAttribute('data-loading')).toBe('icon')
    expect(refresh.textContent).toContain('Segarkan')
    await release()
    expect(refresh.getAttribute('aria-busy')).toBeNull()
    expect(document.querySelector('.ny-radar-sync [role="status"]')?.textContent).toBe('Radar disinkronkan: 1 lowongan baru. 1 sumber gagal dibaca, dicoba lagi nanti.')
    expect(document.querySelector('.ny-radar-sync')?.getAttribute('data-tone')).toBe('warning')
    expect(titles()[0]).toBe('Mobile Developer')

    refreshStatus = 429
    await click(refresh)
    expect(document.querySelector('.ny-radar-sync')?.textContent).toBe('Radar baru saja disinkronkan. Coba lagi dalam 4 menit.')
    expect(document.querySelector('.ny-radar-sync')?.getAttribute('data-tone')).toBe('info')
  })

  it('empty Ditandai and Dilamar views, and an empty radar', async () => {
    jobs = jobs.map((item) => ({ ...item, saved: false, applied: false, note: null }))
    await mount()
    await pickTab('Ditandai')
    expect(panel().querySelector('.ny-state-title')?.textContent).toBe('Belum ada lowongan yang ditandai')
    expect(panel().querySelector('.ny-list-empty')).toBeNull()
    expect(buttonIn(document.body, 'Reset filter')).toBeUndefined()
    await pickTab('Dilamar')
    expect(panel().querySelector('.ny-state-title')?.textContent).toBe('Belum ada lowongan yang dilamar')
    act(() => root!.unmount())
    root = undefined
    document.body.replaceChildren()
    jobs = []
    await mount()
    expect(panel().querySelector('.ny-state-title')?.textContent).toBe('Radar belum punya lowongan')
    expect(text()).toContain('Tekan Segarkan')
  })

  it('a list that cannot load says so, and Coba lagi tries again', async () => {
    failList = 1
    await mount()
    expect(document.querySelector('.ny-state[role="alert"]')?.textContent).toContain('Job Radar belum bisa dimuat')
    expect(text()).toContain('Database sedang sibuk.')
    await click(buttonIn(document.body, 'Coba lagi'))
    expect(titles()).toHaveLength(3)
  })

  it('loads the next page on request', async () => {
    jobs = Array.from({ length: 35 }, (_, at) => job({ id: `p${at}`, title: `Product Designer ${at}`, postedAt: new Date(Date.UTC(2026, 11, 27) - at * 3_600_000).toISOString() }))
    await mount()
    expect(rows()).toHaveLength(30)
    expect(document.querySelector('.ny-radar-more .ny-content-count')?.textContent).toBe('30 dari 35')
    await click(buttonIn(document.body, 'Muat lebih banyak'))
    expect(lastGet().query.get('offset')).toBe('30')
    expect(rows()).toHaveLength(35)
    expect(buttonIn(document.body, 'Muat lebih banyak')).toBeUndefined()
  })
})
