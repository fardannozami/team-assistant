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

beforeEach(() => {
  jobs = seed()
  calls = []
  failList = 0
  refreshStatus = 200
  held = null
  holdNext = null
  window.localStorage.clear()
})
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

const text = () => document.body.textContent ?? ''
const cards = () => [...document.querySelectorAll<HTMLElement>('.ny-radar-card:not(.ny-radar-card--skeleton)')]
const titles = () => cards().map((card) => card.querySelector('.ny-radar-card-title')?.textContent)
const card = (title: string) => cards().find((item) => item.querySelector('.ny-radar-card-title')?.textContent === title)!
const buttonIn = (scope: ParentNode, label: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim() === label || node.textContent?.trim().startsWith(`${label}`))
const segment = (group: string, label: string) => buttonIn(document.querySelector(`[role="group"][aria-label="${group}"]`)!, label)!
const click = async (element: HTMLElement | undefined | null) => { expect(element).toBeTruthy(); await act(async () => { element!.click() }); await settle() }
const lastGet = () => calls.filter((call) => call.method === 'GET').at(-1)!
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

describe('Job Radar page', () => {
  it('shows skeleton cards first, then the active openings with counts, monograms and no external image', async () => {
    holdNext = 'list'
    await mount()
    expect(document.querySelectorAll('.ny-radar-card--skeleton').length).toBeGreaterThan(0)
    expect(status()).toBe('Memuat lowongan…')
    await release()
    expect(titles()).toEqual(['Senior Product Designer', 'Frontend Engineer', 'Backend Engineer (Go)'])
    expect(segment('Kategori', 'Semua').textContent).toContain('3')
    expect(segment('Kategori', 'UI/UX').textContent).toContain('1')
    expect(segment('Kategori', 'Developer').textContent).toContain('2')
    expect(segment('Status penanda', 'Ditandai').textContent).toContain('2')
    expect(segment('Status penanda', 'Dilamar').textContent).toContain('1')
    expect(card('Senior Product Designer').querySelector('.ny-radar-monogram')?.textContent).toBe('NL')
    expect(card('Frontend Engineer').textContent).toContain('Ditandai oleh Raka Pratama')
    expect(card('Backend Engineer (Go)').textContent).toContain('Dilamar oleh Raka Pratama')
    expect(document.querySelectorAll('img').length).toBe(0)
    expect(text()).toContain('Terakhir disinkronkan')
    const open = card('Senior Product Designer').querySelector<HTMLAnchorElement>('a.ny-radar-open')!
    expect(open.getAttribute('href')).toBe('https://jobs.example.com/a')
    expect(open.getAttribute('target')).toBe('_blank')
    expect(open.getAttribute('rel')).toBe('noopener noreferrer')
    expect(window.localStorage.length).toBe(0)
  })

  it('filters UI/UX, Developer, Ditandai (inactive ones included) and Dilamar', async () => {
    await mount()
    await click(segment('Kategori', 'UI/UX'))
    expect(lastGet().query.get('category')).toBe('uiux')
    expect(titles()).toEqual(['Senior Product Designer'])
    await click(segment('Kategori', 'Developer'))
    expect(titles()).toEqual(['Frontend Engineer', 'Backend Engineer (Go)'])
    expect(segment('Kategori', 'Developer').getAttribute('aria-pressed')).toBe('true')
    await click(segment('Kategori', 'Semua'))
    await click(segment('Status penanda', 'Ditandai'))
    expect(lastGet().query.get('mark')).toBe('saved')
    expect(titles()).toEqual(['Frontend Engineer', 'UX Researcher'])
    expect(card('UX Researcher').textContent).toContain('Tidak aktif di sumber')
    expect(card('UX Researcher').getAttribute('data-inactive')).toBe('true')
    await click(segment('Status penanda', 'Dilamar'))
    expect(titles()).toEqual(['Backend Engineer (Go)'])
    expect(window.localStorage.length).toBe(0)
    expect(window.location.hash).toBe('')
  })

  it('searches title, company and tags after a pause in typing; an empty result offers a reset', async () => {
    await mount()
    const input = document.querySelector<HTMLInputElement>('#ny-radar-search')!
    await type(input, 'figma')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    await settle()
    expect(lastGet().query.get('q')).toBe('figma')
    expect(titles()).toEqual(['Senior Product Designer'])
    await type(input, 'kopi')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    await settle()
    expect(titles()).toEqual(['Backend Engineer (Go)'])
    await type(input, 'zzz')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    await settle()
    expect(cards()).toHaveLength(0)
    expect(text()).toContain('Tidak ada lowongan yang cocok')
    expect(text()).toContain('"zzz"')
    await click(buttonIn(document.body, 'Reset filter'))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    await settle()
    expect(titles()).toHaveLength(3)
  })

  it('Tandai spins only on that button; the card\'s other action waits, other cards stay usable', async () => {
    await mount()
    holdNext = 'mark'
    const target = card('Senior Product Designer')
    const save = buttonIn(target, 'Tandai')!
    const width = save.textContent
    await act(async () => { save.click() })
    await settle()
    expect(save.getAttribute('aria-busy')).toBe('true')
    expect(save.disabled).toBe(true)
    expect(save.textContent).toContain(width!)
    expect(buttonIn(target, 'Dilamar')!.disabled).toBe(true)
    expect(buttonIn(target, 'Dilamar')!.getAttribute('aria-busy')).toBeNull()
    expect(buttonIn(card('Frontend Engineer'), 'Tandai')!.disabled).toBe(false)
    expect(buttonIn(card('Frontend Engineer'), 'Dilamar')!.disabled).toBe(false)
    await release()
    const put = calls.find((call) => call.method === 'PUT')!
    expect(put).toMatchObject({ path: 'radar/a/mark', body: { saved: true } })
    const after = buttonIn(card('Senior Product Designer'), 'Tandai')!
    expect(after.getAttribute('aria-pressed')).toBe('true')
    expect(after.getAttribute('aria-busy')).toBeNull()
    expect(card('Senior Product Designer').textContent).toContain('Ditandai oleh Owner')
    expect(segment('Status penanda', 'Ditandai').textContent).toContain('3')
  })

  it('Dilamar toggles, and a marked opening keeps a team note', async () => {
    await mount()
    await click(buttonIn(card('Frontend Engineer'), 'Dilamar'))
    expect(calls.filter((call) => call.method === 'PUT').at(-1)).toMatchObject({ path: 'radar/b/mark', body: { applied: true } })
    expect(buttonIn(card('Frontend Engineer'), 'Dilamar')!.getAttribute('aria-pressed')).toBe('true')
    expect(status()).toContain('dicatat sudah dilamar')

    // An unmarked opening: the summary, no note editor.
    await click(buttonIn(card('Senior Product Designer'), 'Detail'))
    expect(card('Senior Product Designer').querySelector('.ny-radar-summary-text')?.textContent).toBe('Design mobile apps.\nWork with PMs.')
    expect(card('Senior Product Designer').querySelector('textarea')).toBeNull()
    expect(card('Senior Product Designer').textContent).toContain('Tandai lowongan atau catat sebagai dilamar')

    const applied = card('Backend Engineer (Go)')
    await click(buttonIn(applied, 'Detail'))
    expect(buttonIn(applied, 'Detail')!.getAttribute('aria-expanded')).toBe('true')
    const note = applied.querySelector('textarea')!
    expect(note.value).toBe('Sudah dilamar Raka lewat portofolio B.')
    const saveNote = buttonIn(applied, 'Simpan catatan')!
    expect(saveNote.disabled).toBe(true)
    await type(note, 'Follow up 3 Januari.')
    holdNext = 'mark'
    await act(async () => { buttonIn(card('Backend Engineer (Go)'), 'Simpan catatan')!.click() })
    await settle()
    expect(buttonIn(card('Backend Engineer (Go)'), 'Simpan catatan')!.getAttribute('aria-busy')).toBe('true')
    expect(buttonIn(card('Backend Engineer (Go)'), 'Tandai')!.disabled).toBe(true)
    await release()
    expect(calls.filter((call) => call.method === 'PUT').at(-1)).toMatchObject({ path: 'radar/c/mark', body: { note: 'Follow up 3 Januari.' } })
    expect(card('Backend Engineer (Go)').querySelector('textarea')!.value).toBe('Follow up 3 Januari.')
    expect(status()).toBe('Catatan untuk Backend Engineer (Go) disimpan.')
  })

  it('a failed mark shows its error on that card only', async () => {
    await mount()
    vi.mocked(fetch).mockImplementationOnce(async () => json({ error: 'Lowongan tidak ditemukan.' }, 404))
    await click(buttonIn(card('Frontend Engineer'), 'Tandai'))
    expect(card('Frontend Engineer').querySelector('[role="alert"]')?.textContent).toContain('Lowongan tidak ditemukan.')
    expect(card('Senior Product Designer').querySelector('[role="alert"]')).toBeNull()
    expect(buttonIn(card('Frontend Engineer'), 'Tandai')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('Segarkan spins while it syncs, then says how it went, or asks to wait when it is too soon', async () => {
    await mount()
    const refresh = buttonIn(document.body, 'Segarkan')!
    holdNext = 'refresh'
    await act(async () => { refresh.click() })
    await settle()
    expect(refresh.getAttribute('aria-busy')).toBe('true')
    expect(refresh.textContent).toContain('Segarkan')
    await release()
    expect(refresh.getAttribute('aria-busy')).toBeNull()
    expect(text()).toContain('Radar disinkronkan: 1 lowongan baru. 1 sumber gagal dibaca, dicoba lagi nanti.')
    expect(titles()[0]).toBe('Mobile Developer')

    refreshStatus = 429
    await click(refresh)
    expect(document.querySelector('.ny-radar-sync')?.textContent).toBe('Radar baru saja disinkronkan. Coba lagi dalam 4 menit.')
    expect(document.querySelector('.ny-radar-sync')?.getAttribute('data-tone')).toBe('info')
  })

  it('empty Ditandai and Dilamar views, and an empty radar', async () => {
    jobs = jobs.map((row) => ({ ...row, saved: false, applied: false, note: null }))
    await mount()
    await click(segment('Status penanda', 'Ditandai'))
    expect(text()).toContain('Belum ada lowongan yang ditandai')
    expect(buttonIn(document.body, 'Reset filter')).toBeUndefined()
    await click(segment('Status penanda', 'Dilamar'))
    expect(text()).toContain('Belum ada lowongan yang dilamar')
    act(() => root!.unmount())
    root = undefined
    document.body.replaceChildren()
    jobs = []
    await mount()
    expect(text()).toContain('Radar belum punya lowongan')
  })

  it('a list that cannot load says so, and Coba lagi tries again', async () => {
    failList = 1
    await mount()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Job Radar belum bisa dimuat')
    expect(text()).toContain('Database sedang sibuk.')
    await click(buttonIn(document.body, 'Coba lagi'))
    expect(titles()).toHaveLength(3)
  })

  it('loads the next page on request', async () => {
    jobs = Array.from({ length: 35 }, (_, at) => job({ id: `p${at}`, title: `Product Designer ${at}`, postedAt: new Date(Date.UTC(2026, 11, 27) - at * 3_600_000).toISOString() }))
    await mount()
    expect(cards()).toHaveLength(30)
    expect(text()).toContain('30 dari 35')
    await click(buttonIn(document.body, 'Muat lebih banyak'))
    expect(lastGet().query.get('offset')).toBe('30')
    expect(cards()).toHaveLength(35)
    expect(buttonIn(document.body, 'Muat lebih banyak')).toBeUndefined()
  })
})
