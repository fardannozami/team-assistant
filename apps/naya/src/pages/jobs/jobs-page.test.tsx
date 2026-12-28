// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { nayaJobImportSchema } from '@repo/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me, type Permissions } from '../../access.ts'
import { canOpen, navigation } from '../../routes.ts'
import { Jobs } from '../Jobs.tsx'
import type { Job, JobSettings, JobSummary } from './job-model.ts'
import { FOCUS_RESTORE_MS } from '../../components/ny-ui/focus-restore.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const summary = (over: Partial<JobSummary> & Pick<JobSummary, 'id'>): JobSummary => ({
  platform: 'Upwork', jobUrl: null, status: 'done', error: null, title: `Lowongan ${over.id}`, score: 70, decision: 'APPLY', winChance: null, goal: 2,
  proposalStatus: 'Draft', proposalFormat: null, sentDate: null, tag: null, createdAt: '2026-12-10T03:00:00.000Z', startedAt: null, finishedAt: '2026-12-10T03:05:00.000Z', createdBy: 'Raka Pratama',
  ...over,
})
const JOBS: JobSummary[] = [
  summary({ id: 'j1', title: 'SaaS Dashboard Redesign', score: 86, decision: 'APPLY', winChance: 'tinggi', proposalStatus: 'Interview', proposalFormat: 'Format B - Portfolio-Led', sentDate: '2026-12-08', tag: 'invite', jobUrl: 'https://www.upwork.com/jobs/~01demo' }),
  summary({ id: 'j2', title: 'Landing Page AI Startup', score: 72, decision: 'CONSIDER', proposalStatus: 'Draft', platform: 'Contra' }),
  summary({ id: 'j3', title: null, score: 40, decision: 'SKIP', proposalStatus: 'Rejected / Ghosted', sentDate: '2026-12-01' }),
  summary({ id: 'j4', title: 'Analisis gagal', status: 'failed', error: 'Halaman butuh login.', score: null, decision: null }),
  ...Array.from({ length: 8 }, (_, at) => summary({ id: `j${at + 5}`, title: `Lowongan lama ${at + 1}`, createdAt: '2026-11-0' + (at + 1) + 'T00:00:00.000Z' })),
]
const detailOf = (row: JobSummary, over: Partial<Job> = {}): Job => ({
  ...row, pageText: null, fields: { budget: '$30–45/hr', budgetType: 'Hourly', payVerified: 'Ya', desc: 'Kami butuh desainer dashboard.' }, extra: null, imageSections: ['job', 'client'],
  result: { criteria: [{ name: 'Kecocokan skill', score: 28, max: 30, reason: 'Portofolio SaaS kuat.' }], redFlags: ['Anggaran di bawah pasar'], questions: ['Siapa pengguna utamanya?'] },
  analysis: '## Ringkasan\nLayak dilamar.', proposalText: 'Hai, saya Raka.', externalId: null, createdBy: row.createdBy,
  ...over,
})
const SETTINGS: JobSettings = { profile: 'Senior UI/UX', proposalRules: '', defaultProposalRules: 'Standar bawaan.', updatedAt: '2026-12-14T00:00:00.000Z', updatedBy: 'Raka Pratama' }

const staff = (role: string, extra: Partial<Permissions['see']> = {}): Me => ({
  user: { id: role, name: role, email: `${role}@digdaya.test`, role },
  can: { instruct: true, review: true, comment: true, manageAgents: true, chat: [], see: { allTasks: true, agents: true, calendar: true, usage: true, videos: true, jobs: true, ideas: true, brands: true, ...extra } },
  agents: [],
  hermes: true,
})
const OWNER = staff('Owner')

type Call = { method: string; path: string; body?: Record<string, unknown> }
let calls: Call[] = []
let blobs: Blob[] = []
let root: Root | undefined
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

type Body = Record<string, unknown>
type Routes = {
  list?: () => Response; detail?: (id: string) => Response; image?: (path: string) => Response; settings?: () => Response
  /** PUT /jobs/:id; the API answers `{ ok: true }`. */
  put?: (id: string, body: Body) => Response
  /** POST /jobs/import, once per batch; by default the API's count of what it saved. */
  importRoute?: (body: { proposals: Body[] }, call: number) => Response
  /** GET /jobs/export; by default the first job, made here (`externalId: null`). */
  exportRoute?: () => Response
}
async function mount({ list = () => json({ jobs: JOBS, fetchedAt: '2026-12-16T03:00:00.000Z' }), detail, image, settings = () => json(SETTINGS), put, importRoute, exportRoute }: Routes = {}) {
  let imports = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/naya\//, '').replace(/\?.*$/, '')
    const method = init?.method ?? 'GET'
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined })
    if (method === 'GET' && path === 'jobs') return list()
    if (method === 'GET' && path === 'jobs/settings') return settings()
    if (method === 'PUT' && path === 'jobs/settings') return json({ ...SETTINGS, ...JSON.parse(String(init?.body)), updatedAt: '2026-12-16T04:00:00.000Z' })
    if (method === 'GET' && path === 'jobs/export') return exportRoute ? exportRoute() : json({ proposals: [detailOf(JOBS[0]!)] })
    if (method === 'POST' && path === 'jobs/import') {
      const body = JSON.parse(String(init?.body)) as { proposals: Body[] }
      return importRoute ? importRoute(body, ++imports) : json({ saved: body.proposals.length })
    }
    if (method === 'POST' && path === 'jobs') return json({ id: 'j1' }, 201)
    if (method === 'GET' && /^jobs\/[^/]+\/images\//.test(path)) return image ? image(path) : new Response(new Blob(['<svg/>'], { type: 'image/svg+xml' }), { status: 200 })
    const one = /^jobs\/([^/]+)$/.exec(path)?.[1]
    if (method === 'GET' && one) return detail ? detail(one) : json(detailOf(JOBS.find((row) => row.id === one) ?? JOBS[0]!))
    if (method === 'PUT' && one) return put ? put(one, JSON.parse(String(init?.body)) as Body) : json({ ok: true })
    if (method === 'DELETE' || method === 'POST') return json({ ok: true })
    return json({ error: 'Tidak dikenal.' }, 404)
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root!.render(<MeContext.Provider value={OWNER}><Jobs/></MeContext.Provider>) })
  await settle()
  return host
}
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }

beforeEach(() => {
  calls = []
  blobs = []
  window.localStorage.clear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => { blobs.push(blob); return `blob:mock-${blobs.length}` }, revokeObjectURL: () => {} }))
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0))
})
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

const text = () => document.body.textContent ?? ''
const buttonIn = (scope: ParentNode, label: string | RegExp) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => (typeof label === 'string' ? node.textContent?.trim() === label : label.test(node.textContent?.trim() ?? '')))
const click = async (element: HTMLElement | undefined | null) => { expect(element).toBeTruthy(); await act(async () => { element!.click() }); await settle() }
const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const tab = (name: string) => tabs().find((node) => node.textContent?.startsWith(name))!
/** Radix Tabs select on mousedown (left button), not on click. */
const pickTab = async (name: string) => { await act(async () => { tab(name).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })) }); await settle() }
const panel = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const cards = (scope: ParentNode = panel()) => [...scope.querySelectorAll<HTMLButtonElement>('.ny-job-card')]
const cardTitles = (scope?: ParentNode) => cards(scope).map((card) => card.querySelector('.ny-job-card-title')?.textContent)
const sheet = () => document.querySelector<HTMLElement>('.ny-modal[data-variant="sheet"]')
const dialogs = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')]
const confirmBox = () => dialogs().find((node) => node.classList.contains('ny-confirm'))
const escape = async (target: HTMLElement) => { await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) }); await settle() }
const clickBackdrop = async () => {
  const overlay = document.querySelector('.ny-dialog-overlay')!
  await act(async () => { overlay.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); overlay.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await settle()
}
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const openCard = async (title: string) => {
  const card = cards().find((node) => node.querySelector('.ny-job-card-title')?.textContent === title)!
  card.focus()
  await click(card)
  return card
}

// Each case mounts the whole page with Radix; a cold first mount on a busy machine can pass 5 s, and a timed-out
// act() would then break every later case, so the cases get more room.
describe('Job Analyzer page (Fase 5C)', { timeout: 20_000 }, () => {
  it('opens for Owner, Admin and PM only (see.jobs); an Employee is turned away', () => {
    const employee = staff('Employee', { allTasks: false, agents: false, calendar: false, usage: false, videos: false, jobs: false, ideas: false, brands: false }).can.see
    expect(canOpen('Jobs', staff('Owner').can.see)).toBe(true)
    expect(canOpen('Jobs', staff('Admin').can.see)).toBe(true)
    expect(canOpen('Jobs', staff('PM', { videos: false }).can.see)).toBe(true)
    expect(canOpen('Jobs', employee)).toBe(false)
    expect(navigation.filter((page) => canOpen(page, employee))).not.toContain('Jobs')
  })

  it('has one hidden h1 (no legacy hero) and three Radix tabs with tab panels and arrow keys', async () => {
    const host = await mount()
    expect([...host.querySelectorAll('h1')].map((node) => [node.textContent, node.className])).toEqual([['Job Analyzer', 'ny-sr-only']])
    expect(text()).not.toContain('CLAUDE CODE')
    expect(host.querySelector('.segmented, .job-tabs, .eyebrow')).toBeNull()
    const list = host.querySelector('[role="tablist"]')!
    expect(list.getAttribute('aria-label')).toBe('Bagian Job Analyzer')
    expect(tabs().map((node) => node.firstChild?.textContent)).toEqual(['Analisis', 'Proposal & Analitik', 'Pengaturan'])
    expect(tab('Analisis').getAttribute('aria-selected')).toBe('true')
    const controlled = document.getElementById(tab('Analisis').getAttribute('aria-controls')!)!
    expect(controlled.getAttribute('role')).toBe('tabpanel')
    expect(controlled.hasAttribute('hidden')).toBe(false)

    await act(async () => { tab('Analisis').focus() })
    await act(async () => { tab('Analisis').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    await settle()
    expect(document.activeElement).toBe(tab('Proposal & Analitik'))
    expect(tab('Proposal & Analitik').getAttribute('aria-selected')).toBe('true')
    expect(panel().querySelector('.ny-job-kpis')).not.toBeNull()
    // The form stays mounted (hidden) so its screenshots survive a tab switch.
    expect(controlled.hasAttribute('hidden')).toBe(true)
    expect(controlled.querySelector('#ny-job-form-title')).not.toBeNull()

    // A tab picked with the pointer hides the keyboard ring until a key is pressed on it or it loses focus.
    const settings = tab('Pengaturan')
    await act(async () => { settings.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })) })
    expect(settings.hasAttribute('data-pointer-focus')).toBe(true)
    await act(async () => { settings.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    expect(settings.hasAttribute('data-pointer-focus')).toBe(false)
    await act(async () => { settings.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })) })
    await act(async () => { settings.focus(); settings.blur() })
    expect(settings.hasAttribute('data-pointer-focus')).toBe(false)
  })

  it('lays out the form beside the newest ten, in Indonesian, with "Lihat semua (n)" to the second tab', async () => {
    await mount()
    const layout = panel().querySelector('.ny-job-layout')!
    expect(layout.querySelector('.ny-job-side #ny-job-form-title')?.textContent).toBe('Analisis lowongan baru')
    const recent = layout.querySelector<HTMLElement>('.ny-job-recent')!
    expect(recent.querySelector('h2')?.textContent).toBe('Analisis terbaru')
    expect(cards(recent)).toHaveLength(10)
    expect(cardTitles(recent)).toContain('Lowongan tanpa judul')
    const first = cards(recent)[0]!
    expect([...first.querySelectorAll('.ny-badge')].map((node) => node.textContent)).toEqual(['Lamar', '86 · Prioritas'])
    expect(first.querySelector('.ny-job-card-meta-text')?.textContent).toBe('Upwork · Wawancara · Format B · Portofolio dulu · invite')
    expect(first.getAttribute('aria-label')).toContain('Keputusan Lamar.')
    const failed = cards(recent).find((node) => node.dataset.status === 'failed')!
    expect(failed.textContent).toContain('Gagal')
    expect(failed.textContent).toContain('Halaman butuh login.')
    for (const banned of ['APPLY', 'CONSIDER', 'SKIP', 'Untitled job', 'Interview', 'Rejected', 'Proposal & Analytics', '↗', '＋', '✓']) expect(text()).not.toContain(banned)

    await click(buttonIn(recent, /^Lihat semua/))
    expect(buttonIn(document, /^Lihat semua/)?.textContent).toBe('Lihat semua (12)')
    expect(tab('Proposal & Analitik').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tab('Proposal & Analitik'))
    expect(cards()).toHaveLength(12)
    expect(panel().querySelector('.ny-content-count')?.textContent).toBe('12 lowongan')
  })

  it('shows 5 KPI tiles and 3 bar lists in Indonesian on Proposal & Analitik', async () => {
    await mount()
    await pickTab('Proposal & Analitik')
    const kpis = [...panel().querySelectorAll('.ny-job-kpi')].map((node) => [node.querySelector('dt')?.textContent, node.querySelector('dd')?.textContent])
    expect(kpis).toEqual([['Proposal terkirim', '2'], ['Menuju wawancara', '50%'], ['Diterima', '0'], ['Konversi diterima', '0%'], ['Rata-rata skor', '69dari 100']])
    const charts = [...panel().querySelectorAll('.ny-job-chart')]
    expect(charts.map((node) => node.querySelector('h3')?.textContent)).toEqual(['Status proposal', 'Uji A/B format proposal', 'Keputusan Claude'])
    expect([...charts[0]!.querySelectorAll('.ny-bar-label')].map((node) => node.textContent)).toEqual(['Draf', 'Terkirim', 'Dilihat', 'Wawancara', 'Diterima', 'Ditolak / Tanpa Kabar'])
    expect(charts[1]!.textContent).toContain('Format B · Portofolio dulu')
    expect(charts[1]!.textContent).toContain('100% wawancara')
    expect([...charts[2]!.querySelectorAll('.ny-bar-label')].map((node) => node.textContent)).toEqual(['Lamar', 'Pertimbangkan', 'Lewati'])
    expect(panel().querySelector('.ny-bar-fill')?.getAttribute('style')).toMatch(/^width: \d+%;?$/)
  })

  it('filters by Keputusan, Status proposal and Platform with chips, searches on "/", and tells empty states apart', async () => {
    await mount()
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })) })
    await settle()
    expect(tab('Proposal & Analitik').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(document.querySelector('#ny-job-search'))

    await click(buttonIn(panel().querySelector('.ny-pagebar')!, /^Filter/))
    const popover = document.querySelector<HTMLElement>('[aria-label="Filter proposal"]')!
    expect([...popover.querySelectorAll('legend')].map((node) => node.textContent)).toEqual(['Keputusan', 'Status proposal', 'Platform'])
    const option = (label: string) => [...popover.querySelectorAll<HTMLLabelElement>('label')].find((node) => node.textContent === label)!.querySelector('input')!
    await click(option('Pertimbangkan'))
    expect(cardTitles()).toEqual(['Landing Page AI Startup'])
    await click(option('Upwork'))
    expect(cardTitles()).toEqual([])
    expect(panel().querySelector('.ny-list-empty')?.textContent).toContain('Tidak ada lowongan yang cocok dengan filter saat ini.')
    expect([...document.querySelectorAll('.ny-chips .ny-chip-label')].map((node) => node.textContent)).toEqual(['Keputusan Pertimbangkan', 'Platform Upwork'])
    await click(buttonIn(document.querySelector('.ny-chips')!, 'Reset semua'))
    expect(cards()).toHaveLength(12)

    await type(document.querySelector<HTMLInputElement>('#ny-job-search')!, 'invite')
    expect(cardTitles()).toEqual(['SaaS Dashboard Redesign'])
    expect(panel().querySelector('.ny-content-count')?.textContent).toBe('1 dari 12')
  })

  it('exports CSV and JSON and imports JSON with the original values (not the Indonesian labels)', async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await mount()
    await pickTab('Proposal & Analitik')
    const actions = panel().querySelector<HTMLElement>('.ny-job-data-actions')!
    expect([...actions.querySelectorAll('button')].map((node) => node.textContent)).toEqual(['Ekspor JSON', 'Ekspor CSV', 'Impor JSON'])
    expect([...actions.querySelectorAll('button')].every((node) => node.querySelector('svg'))).toBe(true)

    await click(buttonIn(actions, 'Ekspor CSV'))
    const csv = await blobs.at(-1)!.text()
    const [header, row] = csv.replace(/^\uFEFF/, '').split('\r\n')
    expect(header).toBe('"title","platform","jobUrl","score","category","decision","winChance","proposalStatus","proposalFormat","sentDate","tag","createdAt","proposalText"')
    expect(row).toContain('"APPLY","tinggi","Interview","Format B - Portfolio-Led"')
    expect(row).not.toMatch(/Lamar|Wawancara|Portofolio dulu/)

    await click(buttonIn(actions, 'Ekspor JSON'))
    const exported = JSON.parse(await blobs.at(-1)!.text()) as { proposals: Job[] }
    expect(exported.proposals[0]).toMatchObject({ decision: 'APPLY', proposalStatus: 'Interview', proposalFormat: 'Format B - Portfolio-Led' })
    expect(anchorClick).toHaveBeenCalledTimes(2)

    const input = actions.querySelector<HTMLInputElement>('input[type="file"]')!
    const file = new File([JSON.stringify({ proposals: [{ id: 'old-1', title: 'Lama', status: 'Hired', format: 'Format A - Problem-First', score: 77 }] })], 'lama.json', { type: 'application/json' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
    await settle()
    const imported = calls.find((call) => call.method === 'POST' && call.path === 'jobs/import')!.body as { proposals: Record<string, unknown>[] }
    expect(imported.proposals[0]).toMatchObject({ id: 'old-1', status: 'Hired', format: 'Format A - Problem-First', score: { total: 77 } })
    expect(text()).toContain('1 proposal diimpor atau diperbarui.')
  })

  it('opens JobDetail as a right sheet with Indonesian sections, and returns focus to the card', async () => {
    await mount()
    const card = await openCard('SaaS Dashboard Redesign')
    const box = sheet()!
    expect(box.getAttribute('aria-modal')).toBe('true')
    expect(box.classList.contains('ny-job-sheet')).toBe(true)
    expect(box.querySelector('.ny-modal-title')?.textContent).toBe('SaaS Dashboard Redesign')
    expect(box.querySelector('.ny-crumb')?.textContent).toMatch(/^Upwork · Raka Pratama · /)
    expect([...box.querySelectorAll('.ny-job-head-badges .ny-badge')].map((node) => node.textContent)).toEqual(['86/100 · Prioritas', 'Lamar', 'Peluang tinggi', 'Wawancara'])
    const headings = [...box.querySelectorAll('h3')].map((node) => node.textContent?.trim())
    expect(headings).toEqual(expect.arrayContaining(['Skor per kriteria', 'Tanda bahaya', 'Tanyakan ke klien', 'Analisis lengkap', 'Data lowongan', 'Screenshot (2)', 'Tracking proposal']))
    expect(box.querySelector('.ny-drawer-rail .ny-job-tracking')).not.toBeNull()
    expect(box.querySelector('.ny-job-analysis .md.ny-prose')).not.toBeNull()
    expect(buttonIn(box, 'Salin analisis')?.querySelector('svg')).not.toBeNull()
    expect(box.querySelector('a.ny-job-url')?.textContent).toBe('Buka lowongan (tab baru)')
    // Job data in Indonesian, the budget type translated.
    expect(box.querySelector('.ny-job-facts')!.textContent).toContain('Pembayaran terverifikasiYa')
    expect(box.querySelector('.ny-job-facts')!.textContent).toContain('Tipe anggaranPer jam')
    expect(box.textContent).not.toMatch(/Red flags|Payment verified|Hire rate|↗|✓/)

    await escape(box)
    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(card)
  })

  it('guards unsaved tracking with DraftGuard, asks before discarding, and saves raw values', async () => {
    await mount()
    await openCard('SaaS Dashboard Redesign')
    const box = sheet()!
    const proposal = box.querySelector<HTMLTextAreaElement>('#ny-job-proposal-text')!
    expect(proposal.value).toBe('Hai, saya Raka.')
    expect(box.querySelector('.ny-job-unsaved-badge')).toBeNull()
    await type(proposal, 'Hai, saya Raka. Portofolio terlampir.')
    await type(box.querySelector<HTMLInputElement>('#ny-job-tag')!, 'boosted')
    expect(box.querySelector('.ny-job-unsaved-badge')?.textContent).toBe('Belum disimpan')

    await clickBackdrop()
    expect(sheet()).not.toBeNull()
    await escape(box)
    expect(sheet()).not.toBeNull()
    expect(confirmBox()?.textContent).toContain('Buang perubahan tracking?')
    await click(buttonIn(confirmBox()!, 'Kembali ke form'))
    expect(sheet()!.querySelector<HTMLTextAreaElement>('#ny-job-proposal-text')!.value).toBe('Hai, saya Raka. Portofolio terlampir.')

    await click(buttonIn(sheet()!, 'Simpan tracking'))
    // The date was not touched, so it is not sent (the API keeps it); see the Temuan #4 case below.
    expect(calls.find((call) => call.method === 'PUT' && call.path === 'jobs/j1')?.body).toEqual({
      proposalStatus: 'Interview', proposalFormat: 'Format B - Portfolio-Led', proposalText: 'Hai, saya Raka. Portofolio terlampir.', tag: 'boosted',
    })
    expect(sheet()!.querySelector('.ny-job-unsaved-badge')).toBeNull()
    expect(sheet()!.textContent).toContain('Tracking proposal tersimpan.')
    await escape(sheet()!)
    expect(sheet()).toBeNull()
  })

  it('confirms re-analysis over a draft and deletion with ConfirmDialog, never window.confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await mount({ detail: (id) => json(detailOf(JOBS.find((row) => row.id === id)!, { proposalStatus: 'Draft', proposalText: 'Draf lama.' })) })
    await openCard('Landing Page AI Startup')
    await click(buttonIn(sheet()!, 'Analisis ulang'))
    expect(confirmBox()?.textContent).toContain('Analisis ulang mengganti draf proposal dengan yang baru.')
    expect(document.activeElement?.textContent).toBe('Batal')
    await click(buttonIn(confirmBox()!, 'Batal'))
    expect(calls.some((call) => call.path === 'jobs/j2/retry')).toBe(false)
    await click(buttonIn(sheet()!, 'Analisis ulang'))
    await click(buttonIn(confirmBox()!, 'Analisis ulang'))
    expect(calls.some((call) => call.method === 'POST' && call.path === 'jobs/j2/retry')).toBe(true)
    expect(confirmBox()).toBeUndefined()

    await click(buttonIn(sheet()!, 'Hapus'))
    const box = confirmBox()!
    expect(box.textContent).toContain('Hapus analisis dan proposal ini?')
    expect(box.textContent).toContain('Landing Page AI Startup')
    const remove = buttonIn(box, 'Hapus')!
    expect(remove.className).toContain('ny-btn--danger')
    await click(remove)
    expect(calls.some((call) => call.method === 'DELETE' && call.path === 'jobs/j2')).toBe(true)
    expect(sheet()).toBeNull()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('says clearly when a screenshot cannot be loaded, and retries it', async () => {
    let clientReads = 0
    await mount({ image: (path) => (path.endsWith('/client') && ++clientReads === 1 ? json({ error: 'Berkas tidak ditemukan.' }, 404) : new Response(new Blob(['<svg/>'], { type: 'image/svg+xml' }), { status: 200 })) })
    await openCard('SaaS Dashboard Redesign')
    const shots = sheet()!.querySelector('.ny-job-shots')!
    const broken = shots.querySelector<HTMLElement>('.ny-job-shot[data-status="failed"]')!
    expect(broken.querySelector('[role="alert"]')?.textContent).toContain('Screenshot Info klien gagal dimuat.')
    expect(broken.textContent).toContain('Berkas tidak ditemukan.')
    expect(shots.querySelector('.ny-job-shot[data-status="ready"] img')?.getAttribute('alt')).toBe('Screenshot Judul & deskripsi')
    await click(buttonIn(broken, 'Coba lagi'))
    expect(shots.querySelectorAll('.ny-job-shot[data-status="ready"]')).toHaveLength(2)
  })

  it('posts the same body as before, keeps the draft key, and asks before emptying the form', async () => {
    window.localStorage.setItem('naya-job-draft-v1', JSON.stringify({ jobUrl: 'https://www.upwork.com/jobs/~01abc', fields: { title: 'Desain dashboard' }, goal: 3 }))
    const host = await mount()
    const form = host.querySelector<HTMLElement>('.ny-job-form')!
    expect(form.querySelector<HTMLInputElement>('#ny-job-url')!.value).toBe('https://www.upwork.com/jobs/~01abc')
    expect(form.querySelector('a.ny-btn')?.textContent).toBe('Buka tautan (tab baru)')
    expect(form.querySelectorAll('.ny-dropzone-icon svg')).toHaveLength(4)
    // The manual section opens when a title is in the draft, with Indonesian labels and Radix selects.
    const manual = [...form.querySelectorAll<HTMLButtonElement>('.ny-accordion-trigger')].find((node) => node.textContent?.startsWith('Isian manual'))!
    expect(manual.getAttribute('aria-expanded')).toBe('true')
    const labels = [...form.querySelectorAll('.ny-job-manual .ny-label')].map((node) => node.textContent)
    expect(labels).toEqual(['Judul lowongan', 'Deskripsi lowongan', 'Tipe anggaran', 'Anggaran / tarif', 'Durasi', 'Tingkat pengalaman / connects', 'Pembayaran terverifikasi', 'Total belanja klien', 'Tingkat perekrutan', 'Rating klien', 'Lowongan diposting', 'Lokasi', 'Catatan klien lain', 'Jumlah proposal', 'Sedang wawancara', 'Undangan', 'Terakhir dilihat', 'Diposting'])
    expect(form.querySelectorAll('.ny-job-manual [role="combobox"]')).toHaveLength(2)
    expect(form.querySelector('.ny-job-manual select:not([aria-hidden="true"])')).toBeNull()

    await click(buttonIn(form, 'Analisis dengan Claude'))
    expect(calls.find((call) => call.method === 'POST' && call.path === 'jobs')?.body).toEqual({ platform: 'Upwork', jobUrl: 'https://www.upwork.com/jobs/~01abc', fields: { title: 'Desain dashboard' }, goal: 3, images: [] })
    expect(sheet()).not.toBeNull()
    await escape(sheet()!)

    await type(form.querySelector<HTMLTextAreaElement>('#ny-job-extra')!, 'Klien lama')
    expect(JSON.parse(window.localStorage.getItem('naya-job-draft-v1')!)).toMatchObject({ extra: 'Klien lama', goal: 3 })
    await click(buttonIn(form, 'Kosongkan form'))
    expect(confirmBox()?.textContent).toContain('Kosongkan form?')
    await click(buttonIn(confirmBox()!, 'Kosongkan'))
    expect(form.querySelector<HTMLTextAreaElement>('#ny-job-extra')!.value).toBe('')
    expect(buttonIn(form, 'Kosongkan form')?.disabled).toBe(true)
  })

  it('refuses an empty form and a wrong screenshot type with a message', async () => {
    const host = await mount()
    const form = host.querySelector<HTMLElement>('.ny-job-form')!
    await click(buttonIn(form, 'Analisis dengan Claude'))
    expect(form.querySelector('[role="alert"]')?.textContent).toContain('Isi minimal satu')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    const input = form.querySelector<HTMLInputElement>('.ny-dropzone input[type="file"]')!
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.pdf', { type: 'application/pdf' })], configurable: true })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
    await settle()
    expect(form.querySelector('[role="alert"]')?.textContent).toBe('Screenshot harus PNG, JPEG, WebP, atau GIF.')
  })

  it('shows skeletons first, an error panel with a retry, and an empty state per tab', async () => {
    const markup = renderToStaticMarkup(<MeContext.Provider value={OWNER}><Jobs/></MeContext.Provider>)
    expect(markup).toContain('ny-job-card--skeleton')
    expect(markup).toContain('Memuat daftar analisis')

    let reads = 0
    let host = await mount({ list: () => (++reads === 1 ? json({ error: 'Worker sibuk.' }, 503) : json({ jobs: JOBS, fetchedAt: '2026-12-16T03:00:00.000Z' })) })
    const failure = host.querySelector('.ny-job-recent .ny-state[data-tone="danger"]')!
    expect(failure.getAttribute('role')).toBe('alert')
    expect(failure.textContent).toContain('Daftar analisis belum bisa dimuat')
    expect(failure.textContent).toContain('Worker sibuk.')
    await click(buttonIn(failure, 'Coba lagi'))
    expect(cards(host.querySelector('.ny-job-recent')!)).toHaveLength(10)
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()

    host = await mount({ list: () => json({ jobs: [], fetchedAt: '2026-12-16T03:00:00.000Z' }) })
    expect(host.querySelector('.ny-job-recent .ny-list-empty')?.textContent).toContain('Belum ada analisis')
    expect(buttonIn(host, /^Lihat semua/)).toBeUndefined()
    await pickTab('Proposal & Analitik')
    const empty = panel().querySelector('.ny-state')!
    expect(empty.textContent).toContain('Belum ada proposal')
    await click(buttonIn(empty, 'Analisis lowongan'))
    expect(tab('Analisis').getAttribute('aria-selected')).toBe('true')
  })

  it('loads, saves and restores the settings with a skeleton, an error + retry, and ConfirmDialog', async () => {
    let reads = 0
    await mount({ settings: () => (++reads === 1 ? json({ error: 'Pengaturan sibuk.' }, 503) : json(SETTINGS)) })
    await pickTab('Pengaturan')
    const card = panel().querySelector<HTMLElement>('.ny-job-settings')!
    expect(card.querySelector('.ny-state[data-tone="danger"]')?.textContent).toContain('Pengaturan sibuk.')
    await click(buttonIn(card, 'Coba lagi'))
    const rules = card.querySelector<HTMLTextAreaElement>('#ny-job-rules')!
    expect(rules.value).toBe('Standar bawaan.')
    await type(rules, 'Maks. 150 kata.')
    await click(buttonIn(card, 'Kembalikan bawaan'))
    expect(confirmBox()?.textContent).toContain('Kembalikan standar proposal bawaan?')
    await click(buttonIn(confirmBox()!, 'Kembalikan bawaan'))
    expect(rules.value).toBe('Standar bawaan.')
    await type(card.querySelector<HTMLTextAreaElement>('#ny-job-profile')!, 'Senior UI/UX, JSS 97%')
    await click(buttonIn(card, 'Simpan Pengaturan'))
    expect(calls.find((call) => call.method === 'PUT' && call.path === 'jobs/settings')?.body).toEqual({ profile: 'Senior UI/UX, JSS 97%', proposalRules: 'Standar bawaan.' })
    expect(card.textContent).toContain('Tersimpan. Berlaku untuk analisis berikutnya.')
  })
})

/** React's onBlur listens to focusout. */
const blur = async (element: HTMLElement) => { await act(async () => { element.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) }); await settle() }
async function importJson(content: unknown) {
  const input = panel().querySelector<HTMLInputElement>('.ny-job-data-actions input[type="file"]')!
  Object.defineProperty(input, 'files', { value: [new File([JSON.stringify(content)], 'impor.json', { type: 'application/json' })], configurable: true })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  await settle()
}
const importBodies = () => calls.filter((call) => call.method === 'POST' && call.path === 'jobs/import').map((call) => call.body as { proposals: Body[] })
const IMPORTED = { criteria: [], redFlags: [], questions: [], imported: true }

// What the parity audit found between the page and the real API (apps/api jobs.ts + nayaJob*Schema), which the
// old mock let through.
describe('Job Analyzer against the real API (audit)', { timeout: 30_000 }, () => {
  it('imports this page\'s own export: nulls dropped, batches of 500, an id for every record, no copy of a record still here (Temuan #1)', async () => {
    await mount()
    await pickTab('Proposal & Analitik')
    const exportedHere = { ...detailOf(JOBS[0]!), proposalFormat: null }
    const fromElsewhere = detailOf(summary({ id: '8f1e4b1c-0000-4000-8000-0000000000aa', title: null, score: null, proposalFormat: null }), { proposalText: null })
    const old = Array.from({ length: 1200 }, (_, at) => ({ id: `old-${at}`, title: `Proposal lama ${at}`, status: 'Draft', format: null, score: null }))
    await importJson({ exportedAt: '2026-12-16T03:00:00.000Z', proposals: [exportedHere, fromElsewhere, { title: 'Tanpa id', status: 'Sent' }, 42, ...old] })

    // What is already here was read once (GET /export), before anything went out.
    expect(calls.filter((call) => call.method === 'GET' && call.path === 'jobs/export')).toHaveLength(1)
    const bodies = importBodies()
    expect(bodies.map((body) => body.proposals.length)).toEqual([500, 500, 202])
    for (const body of bodies) {
      expect(nayaJobImportSchema.safeParse(body).success).toBe(true)
      expect(JSON.stringify(body)).not.toContain('null')
    }
    const sent = bodies.flatMap((body) => body.proposals)
    expect(sent.map((item) => item.id)).not.toContain('j1')
    expect(sent[0]).toMatchObject({ id: '8f1e4b1c-0000-4000-8000-0000000000aa', status: 'Draft', fields: { budget: '$30–45/hr' } })
    for (const key of ['title', 'format', 'proposalText', 'result', 'extra']) expect(sent[0], key).not.toHaveProperty(key)
    // No total (its score was null), but its criteria and red flags go where POST /import reads them (Bug #1).
    expect(sent[0]!.score).toEqual({ details: [{ name: 'Kecocokan skill', score: 28, max: 30, reason: 'Portofolio SaaS kuat.' }], redFlags: ['Anggaran di bawah pasar'] })
    expect(sent[1]!.id).toMatch(/^import-[0-9a-f]{16}$/)
    expect(sent.every((item) => typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 100)).toBe(true)
    expect(text()).toContain('1202 proposal diimpor atau diperbarui. 1 dilewati karena sudah ada di Naya. 1 data dilewati karena bukan proposal yang valid. 1 proposal tanpa id diberi id otomatis.')
  })

  it('imports its own export again with the analysis kept, and leaves a fuller analysis here alone (Bug #1)', async () => {
    const criterion = { name: 'Kecocokan skill', score: 28, max: 30, reason: 'Portofolio SaaS kuat.' }
    const rows = [
      // Imported before and unchanged since.
      detailOf(JOBS[0]!, { externalId: 'old-1', extra: 'Klien minta mulai minggu ini.', result: { criteria: [criterion], redFlags: ['Anggaran di bawah pasar'], questions: [], imported: true } }),
      // Imported, then analysed again: it has questions the import cannot bring back.
      detailOf(JOBS[1]!, { externalId: 'old-2' }),
    ]
    await mount({ exportRoute: () => json({ exportedAt: '2026-12-16T03:00:00.000Z', proposals: rows }) })
    await pickTab('Proposal & Analitik')
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await click(buttonIn(panel().querySelector('.ny-job-data-actions')!, 'Ekspor JSON'))
    expect(anchorClick).toHaveBeenCalledTimes(1)
    await importJson(JSON.parse(await blobs.at(-1)!.text()) as unknown)

    const sent = importBodies().flatMap((body) => body.proposals)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ id: 'old-1', score: { total: 86, details: [criterion], redFlags: ['Anggaran di bawah pasar'] }, fields: { extra: 'Klien minta mulai minggu ini.' } })
    expect(nayaJobImportSchema.safeParse({ proposals: sent }).success).toBe(true)
    expect(text()).toContain('1 proposal diimpor atau diperbarui. 1 dilewati agar analisis yang lebih lengkap di Naya tidak tertimpa.')

    // Only the fuller one in the file: nothing goes out, and the line says why.
    calls = []
    await importJson([{ id: 'old-2', title: 'Landing Page AI Startup', status: 'Sent', score: 72 }])
    expect(importBodies()).toHaveLength(0)
    expect(text()).toContain('Tidak ada yang diimpor: 1 proposal dibiarkan agar analisis yang lebih lengkap di Naya tidak tertimpa.')
  })

  it('stops at a refused batch and says how many were already saved', async () => {
    await mount({ importRoute: (body, call) => (call === 2 ? json({ error: 'proposals.3.title: Expected string, received number' }, 400) : json({ saved: body.proposals.length })) })
    await pickTab('Proposal & Analitik')
    const listReads = calls.filter((call) => call.method === 'GET' && call.path === 'jobs').length
    await importJson(Array.from({ length: 1100 }, (_, at) => ({ id: `old-${at}`, title: `Proposal ${at}` })))
    expect(importBodies()).toHaveLength(2)
    const alert = panel().querySelector('[role="alert"]')?.textContent ?? text()
    expect(alert).toContain('Impor berhenti di batch 2 dari 3: proposals.3.title: Expected string, received number 500 proposal sudah tersimpan.')
    // What was saved shows up: the list is read again.
    expect(calls.filter((call) => call.method === 'GET' && call.path === 'jobs').length).toBeGreaterThan(listReads)
  })

  it('takes the date the API filled in after a save, and sends null only when the person empties it (Temuan #4)', async () => {
    let server = detailOf(JOBS[1]!, { proposalStatus: 'Sent', sentDate: null, tag: null })
    await mount({
      detail: () => json(server),
      // As jobs.ts PUT: a status other than Draft without a date gets today, unless the row already has one.
      put: (_id, body) => {
        const before = server.sentDate
        const next = { ...server, ...(body.proposalStatus ? { proposalStatus: body.proposalStatus as Job['proposalStatus'] } : {}), ...('tag' in body ? { tag: body.tag as string | null } : {}) }
        if (body.sentDate !== undefined) next.sentDate = body.sentDate as string | null
        if (body.proposalStatus && body.proposalStatus !== 'Draft' && !body.sentDate && !before) next.sentDate = '2026-12-17'
        server = next
        return json({ ok: true })
      },
    })
    await openCard('Landing Page AI Startup')
    const date = () => sheet()!.querySelector<HTMLInputElement>('#ny-job-sent-date')!
    const puts = () => calls.filter((call) => call.method === 'PUT' && call.path === 'jobs/j2').map((call) => call.body)
    expect(date().value).toBe('')

    await type(sheet()!.querySelector<HTMLInputElement>('#ny-job-tag')!, 'boosted')
    await click(buttonIn(sheet()!, 'Simpan tracking'))
    expect(puts()[0]).not.toHaveProperty('sentDate')
    expect(date().value).toBe('2026-12-17')
    expect(sheet()!.querySelector('.ny-job-unsaved-badge')).toBeNull()

    // The second save in the same panel used to send the old empty date back as null and wipe it.
    await type(sheet()!.querySelector<HTMLInputElement>('#ny-job-tag')!, 'invite')
    await click(buttonIn(sheet()!, 'Simpan tracking'))
    expect(puts()[1]).not.toHaveProperty('sentDate')
    expect(server.sentDate).toBe('2026-12-17')
    expect(date().value).toBe('2026-12-17')

    await type(date(), '')
    await click(buttonIn(sheet()!, 'Simpan tracking'))
    expect(puts()[2]).toMatchObject({ sentDate: null })
    expect(server.sentDate).toBeNull()
  })

  it('adds https:// to a link without one, and says inline what is wrong with a bad link (Temuan #6)', async () => {
    const host = await mount()
    const form = host.querySelector<HTMLElement>('.ny-job-form')!
    const url = form.querySelector<HTMLInputElement>('#ny-job-url')!
    await type(url, 'www.upwork.com/jobs/~01xyz')
    await blur(url)
    expect(url.value).toBe('https://www.upwork.com/jobs/~01xyz')
    expect(form.querySelector('#ny-job-url-error')).toBeNull()
    await click(buttonIn(form, 'Analisis dengan Claude'))
    expect(calls.find((call) => call.method === 'POST' && call.path === 'jobs')?.body).toMatchObject({ jobUrl: 'https://www.upwork.com/jobs/~01xyz' })
    await escape(sheet()!)

    // Sent without leaving the box: still fixed before it goes out.
    await type(url, 'contra.com/p/42')
    await click(buttonIn(form, 'Analisis dengan Claude'))
    expect(calls.filter((call) => call.method === 'POST' && call.path === 'jobs').at(-1)?.body).toMatchObject({ jobUrl: 'https://contra.com/p/42' })
    await escape(sheet()!)

    await type(url, 'https://upwork')
    await blur(url)
    const error = form.querySelector('#ny-job-url-error')!
    expect(error.getAttribute('role')).toBe('alert')
    expect(error.textContent).toBe('Tautan tidak valid. Contoh: https://www.upwork.com/jobs/~01…')
    expect(url.getAttribute('aria-invalid')).toBe('true')
    expect(url.getAttribute('aria-describedby')).toContain('ny-job-url-error')
    const posts = calls.filter((call) => call.method === 'POST' && call.path === 'jobs').length
    await click(buttonIn(form, 'Analisis dengan Claude'))
    expect(calls.filter((call) => call.method === 'POST' && call.path === 'jobs')).toHaveLength(posts)
    expect(document.activeElement).toBe(url)
    expect(form.querySelector('.ny-form-error')?.textContent).toBe('Periksa tautan lowongan sebelum mengirim.')
    await type(url, 'https://www.upwork.com/jobs/~01ok')
    expect(form.querySelector('#ny-job-url-error')).toBeNull()
    expect(url.hasAttribute('aria-invalid')).toBe(false)
  })

  it('cuts what "Ekstrak teks halaman" reads to the API\'s limits, says so, and keeps 50 as the count fields\' limit (Temuan #5)', async () => {
    const title = `Senior Product Designer ${'untuk dashboard fintech '.repeat(15)}`.trim()
    const pageText = ['Upwork', title, 'Posted 2 hours ago', 'Summary', 'Deskripsi'.padEnd(25_000, 'x'), 'Hourly', '$40.00-$60.00', 'About the client', 'Payment method verified', '72% hire rate'].join('\n')
    expect(title.length).toBeGreaterThan(300)
    window.localStorage.setItem('naya-job-draft-v1', JSON.stringify({ pageText }))
    const host = await mount()
    const form = host.querySelector<HTMLElement>('.ny-job-form')!
    await click(buttonIn(form, 'Ekstrak teks halaman'))
    expect(form.querySelector('.ny-form-success')?.textContent).toContain('Dipotong ke batas maksimal: Judul lowongan (300 karakter), Deskripsi lowongan (20.000 karakter).')
    expect(form.querySelector<HTMLInputElement>('#ny-job-field-title')!.value).toHaveLength(300)
    expect(form.querySelector<HTMLTextAreaElement>('#ny-job-field-desc')!.value).toHaveLength(20_000)
    expect(form.querySelector<HTMLInputElement>('#ny-job-field-hireRate')!.value).toBe('72%')
    for (const key of ['hireRate', 'rating', 'posted', 'proposals', 'interviewing', 'invites']) expect(form.querySelector(`#ny-job-field-${key}`)?.getAttribute('maxlength'), key).toBe('50')

    await click(buttonIn(form, 'Analisis dengan Claude'))
    const fields = (calls.find((call) => call.method === 'POST' && call.path === 'jobs')?.body as { fields: Record<string, string> }).fields
    expect(fields.title).toHaveLength(300)
    expect(fields.desc).toHaveLength(20_000)
  })

  it('cuts an old draft\'s field over the limit before sending, and says so', async () => {
    window.localStorage.setItem('naya-job-draft-v1', JSON.stringify({ fields: { title: 'Desain dashboard', hireRate: 'x'.repeat(80) } }))
    const host = await mount()
    const form = host.querySelector<HTMLElement>('.ny-job-form')!
    await click(buttonIn(form, 'Analisis dengan Claude'))
    expect((calls.find((call) => call.method === 'POST' && call.path === 'jobs')?.body as { fields: Record<string, string> }).fields.hireRate).toHaveLength(50)
    expect(form.querySelector('.ny-form-success')?.textContent).toContain('Dipotong ke batas maksimal: Tingkat perekrutan (50 karakter).')
  })

  it('turns "Analisis ulang" off, with the reason, for an imported record the API cannot analyze again (edge case 409)', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await mount({ detail: (id) => json(detailOf(JOBS.find((row) => row.id === id)!, { externalId: 'old-1', result: IMPORTED, pageText: null, jobUrl: null, fields: {}, imageSections: [], proposalText: 'Draf lama.' })) })
    await openCard('Landing Page AI Startup')
    const retry = buttonIn(sheet()!, 'Analisis ulang')!
    expect(retry.getAttribute('aria-disabled')).toBe('true')
    // Still focusable (a disabled button would get no hover or focus, so no tooltip).
    expect(retry.disabled).toBe(false)
    const reason = document.getElementById(retry.getAttribute('aria-describedby')!.split(' ')[0]!)!
    expect(reason.textContent).toBe('Data impor ini tidak punya isi lowongan (tautan, teks halaman, atau isian) untuk dianalisis ulang.')
    await click(retry)
    expect(calls.some((call) => call.path === 'jobs/j2/retry')).toBe(false)
    expect(confirmBox()).toBeUndefined()
    // Past the quiet moment after a dialog closes (G-59): the previous case may have just closed one.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, FOCUS_RESTORE_MS + 50)) })
    await act(async () => { retry.focus() })
    await settle()
    expect(document.querySelector('.ny-tooltip')?.textContent).toContain('Data impor ini tidak punya isi lowongan')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps "Analisis ulang" for an imported record that has something to read', async () => {
    await mount({ detail: (id) => json(detailOf(JOBS.find((row) => row.id === id)!, { externalId: 'old-1', result: IMPORTED, pageText: null, jobUrl: null, fields: { title: 'Desain landing page' } })) })
    await openCard('Landing Page AI Startup')
    const retry = buttonIn(sheet()!, 'Analisis ulang')!
    expect(retry.hasAttribute('aria-disabled')).toBe(false)
    await click(retry)
    // The record holds a draft proposal, so it asks first (as before).
    await click(buttonIn(confirmBox()!, 'Analisis ulang'))
    expect(calls.some((call) => call.method === 'POST' && call.path === 'jobs/j2/retry')).toBe(true)
  })
})

