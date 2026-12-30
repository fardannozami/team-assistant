// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NAYA_IDEA_MAX, NAYA_IDEA_TARGET_MAX, nayaIdeaSchema, nayaIdeaVerdict } from '@repo/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Ideas } from '../Ideas.tsx'
import { IDEA_MAX, IDEA_MIN, TARGET_MAX, TARGET_MIN, verdictOf, type IdeaCheck } from './idea-model.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const DONE: IdeaCheck = {
  id: 'i1', idea: 'Kopi literan langganan', target: 'Kantor kecil di Surabaya', status: 'done', error: null, score: 58, createdAt: '2026-12-28T03:00:00.000Z', createdBy: 'Raka',
  summary: 'Perlu bukti mau bayar.', criteria: [{ name: 'Permintaan pasar', score: 25, max: 30, reason: 'Sudah banyak yang membayar.', fatal: false }], advisors: ['April Dunford', 'Byron Sharp'], report: '## Kesimpulan ketua\nUji ke 10 kantor.', startedAt: null, finishedAt: null,
}
let calls: { method: string; path: string; body?: unknown }[] = []
let root: Root | undefined
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }

async function mount(checks: IdeaCheck[] = [DONE], list?: () => Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/naya\//, '').replace(/\?.*$/, '')
    const method = init?.method ?? 'GET'
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
    if (path === 'ideas') return method === 'POST' ? json({ id: 'i1' }, 201) : list ? list() : json({ checks, fetchedAt: '2026-12-28T04:00:00.000Z' })
    return method === 'GET' ? json(checks.find((check) => `ideas/${check.id}` === path) ?? DONE) : json({ ok: true })
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root!.render(<Ideas/>) })
  await settle()
}
const text = () => document.body.textContent ?? ''
const click = async (element: HTMLElement | null | undefined) => { expect(element).toBeTruthy(); await act(async () => { element!.click() }); await settle() }
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].filter((node) => node.textContent?.trim() === label).at(-1)
async function type(id: string, value: string) {
  await act(async () => {
    const element = document.getElementById(id) as HTMLTextAreaElement | HTMLInputElement
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => { calls = [] })
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.replaceChildren() })

describe('Cek Laku page', { timeout: 20_000 }, () => {
  it('keeps the limits and score bands of @repo/shared', () => {
    expect([IDEA_MAX, TARGET_MAX]).toEqual([NAYA_IDEA_MAX, NAYA_IDEA_TARGET_MAX])
    expect(nayaIdeaSchema.safeParse({ idea: 'x'.repeat(IDEA_MIN), target: 'x'.repeat(TARGET_MIN) }).success).toBe(true)
    expect(nayaIdeaSchema.safeParse({ idea: 'x'.repeat(IDEA_MIN - 1), target: 'x'.repeat(TARGET_MIN) }).success).toBe(false)
    expect(nayaIdeaSchema.safeParse({ idea: 'x'.repeat(IDEA_MIN), target: 'x'.repeat(TARGET_MIN - 1) }).success).toBe(false)
    const labels = { LAKU: 'Berpotensi laku', VALIDASI: 'Perlu validasi', SULIT: 'Sulit laku' }
    for (let score = 0; score <= 100; score++) expect(verdictOf(score).label).toBe(labels[nayaIdeaVerdict(score)])
  })

  it('asks for both fields, then sends them and opens the check', async () => {
    await mount()
    await type('ny-idea-text', '  Kopi literan langganan ')
    await click(button('Cek laku'))
    expect(text()).toContain('Isi target market.')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    await type('ny-idea-target', 'Kantor kecil')
    await click(button('Cek laku'))
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({ path: 'ideas', body: { idea: 'Kopi literan langganan', target: 'Kantor kecil' } })
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('shows the outcome in a sheet, runs it again and deletes it after asking', async () => {
    await mount()
    await click(document.querySelector<HTMLElement>('[data-idea-id="i1"]'))
    const sheet = document.querySelector('[role="dialog"]')!
    for (const part of ['58/100', 'Skor per aspek', '25/30', 'Sudah banyak yang membayar.', 'Perlu validasi', 'Perlu bukti mau bayar.', 'Uji ke 10 kantor.', 'April Dunford, Byron Sharp', 'Kantor kecil di Surabaya']) expect(sheet.textContent).toContain(part)
    await click(document.querySelector<HTMLElement>('[aria-label="Cek ulang"]'))
    expect(calls).toContainEqual({ method: 'POST', path: 'ideas/i1/retry', body: {} })
    await click(document.querySelector<HTMLElement>('[aria-label="Hapus cek"]'))
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
    await click([...document.querySelectorAll<HTMLButtonElement>('.ny-confirm button')].find((node) => node.textContent?.trim() === 'Hapus'))
    expect(calls.some((call) => call.method === 'DELETE' && call.path === 'ideas/i1')).toBe(true)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('opens the check a WhatsApp link names, and drops it from the address on closing', async () => {
    const id = '3f0c1a52-9f0e-4d0a-8a53-1f2e3d4c5b6a'
    window.location.hash = `#/ideas/${id}`
    await mount([{ ...DONE, id }])
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Perlu bukti mau bayar.')
    await click(document.querySelector<HTMLElement>('[aria-label^="Tutup "]'))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(window.location.hash).toBe('#/ideas')
    window.location.hash = ''
  })

  it('explains a total held down by one fatal aspect, and only then', async () => {
    const aspects = [{ name: 'Permintaan pasar', score: 30, max: 30, reason: '', fatal: false }, { name: 'Untung per penjualan', score: 4, max: 20, reason: '', fatal: true }, { name: 'Kemampuan bayar', score: 15, max: 15, reason: '', fatal: false }]
    await mount([{ ...DONE, score: 44, criteria: aspects }])
    await click(document.querySelector<HTMLElement>('[data-idea-id="i1"]'))
    expect(text()).toContain('Skor total dibatasi 44 karena ada kelemahan mendasar di: untung per penjualan.')
    act(() => root!.unmount())
    document.body.replaceChildren()
    await mount([{ ...DONE, score: 34, criteria: [aspects[1]!, { ...aspects[0]!, score: 30 }] }])
    await click(document.querySelector<HTMLElement>('[data-idea-id="i1"]'))
    expect(text()).not.toContain('Skor total dibatasi')
  })

  it('filters by category with counts, searches, and shows everything again after a new idea', async () => {
    const row = (id: string, idea: string, over: Partial<IdeaCheck>): IdeaCheck => ({ ...DONE, id, idea, ...over })
    await mount([row('i1', 'Kopi literan', { score: 58 }), row('i2', 'Katering kantor', { score: 70 }), row('i3', 'Kursus mahal', { score: 44 }), row('i4', 'Kopi gerobak', { score: 45 }), row('i5', 'Jasa rusak', { status: 'failed', score: null, error: 'Waktu habis.' })])
    const shown = () => [...document.querySelectorAll<HTMLElement>('[data-idea-id]')].map((node) => node.dataset.ideaId)
    const filters = () => [...document.querySelectorAll<HTMLButtonElement>('.ny-idea-filter')]
    const filter = (label: string) => filters().find((node) => node.textContent?.startsWith(label))
    expect(filters().map((node) => node.textContent)).toEqual(['Semua 5', 'Berpotensi laku 1', 'Perlu validasi 2', 'Sulit laku 1', 'Gagal 1'])
    await click(filter('Sulit laku'))
    expect(filter('Sulit laku')!.getAttribute('aria-pressed')).toBe('true')
    expect(shown()).toEqual(['i3'])
    await click(filter('Perlu validasi'))
    expect(shown()).toEqual(['i1', 'i4'])
    await type('ny-idea-search', 'gerobak KOPI')
    expect(shown()).toEqual(['i4'])
    expect(filter('Semua')!.textContent).toBe('Semua 1')
    await click(filter('Gagal'))
    expect(text()).toContain('Tidak ada ide yang cocok.')
    await click(button('Tampilkan semua'))
    expect(shown()).toHaveLength(5)
    await click(filter('Gagal'))
    await type('ny-idea-text', 'Ide yang baru sekali')
    await type('ny-idea-target', 'Kantor kecil')
    await click(button('Cek laku'))
    expect(shown()).toHaveLength(5)
  })

  it('puts the results first on a small screen; the form opens in a dialog and keeps its draft', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    await mount()
    expect(document.getElementById('ny-idea-text')).toBeNull()
    await click(button('Cek ide baru'))
    await type('ny-idea-text', 'Kopi literan langganan')
    await click(document.querySelector<HTMLElement>('[aria-label="Tutup formulir"]'))
    expect(document.getElementById('ny-idea-text')).toBeNull()
    await click(button('Cek ide baru'))
    expect((document.getElementById('ny-idea-text') as HTMLTextAreaElement).value).toBe('Kopi literan langganan')
    await type('ny-idea-target', 'Kantor kecil')
    await click(button('Cek laku'))
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Perlu bukti mau bayar.')
  })

  it('says why a check failed, that there is nothing yet, and that the list did not load', async () => {
    await mount([{ ...DONE, status: 'failed', error: 'Waktu habis.', score: null, summary: null, report: null, advisors: [], criteria: [] }])
    expect(text()).toContain('Waktu habis.')
    act(() => root!.unmount())
    await mount([])
    expect(text()).toContain('Belum ada ide yang dicek.')
    act(() => root!.unmount())
    await mount([], () => json({ error: 'Rusak.' }, 500))
    expect(text()).toContain('Daftar cek belum bisa dimuat')
  })
})
