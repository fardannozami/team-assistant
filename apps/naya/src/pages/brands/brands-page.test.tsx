// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me, type Permissions } from '../../access.ts'
import { canOpen, navigation } from '../../routes.ts'
import { Brands } from '../Brands.tsx'
import { EMPTY_BRAND, type Brand } from './brand-model.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const brand = (over: Partial<Brand> & Pick<Brand, 'id' | 'name'>): Brand => ({ ...EMPTY_BRAND, completeness: 40, gaps: ['logo'], updatedAt: '2026-12-10T03:00:00.000Z', updatedBy: 'Raka Pratama', ...over })
const BRANDS: Brand[] = [
  brand({ id: 'b_dig', name: 'Digdaya', isDefault: true, completeness: 100, gaps: [], tagline: 'Teknologi yang bekerja', claims: [{ claim: '40 proyek', source: 'Rekap', status: 'allowed' }], colors: ['#1F6FEB'], services: ['Web'] }),
  brand({ id: 'b_kopi', name: 'Kopi Nusantara', completeness: 55 }),
]

const staff = (role: string, extra: Partial<Permissions['see']> = {}): Me => ({
  user: { id: role, name: role, email: `${role}@digdaya.test`, role },
  can: { instruct: true, review: true, comment: true, manageAgents: true, chat: [], see: { allTasks: true, agents: true, calendar: true, usage: true, videos: true, jobs: true, ideas: true, brands: true, ...extra } },
  agents: [],
  hermes: true,
})

type Call = { method: string; path: string; body?: Record<string, unknown> }
let calls: Call[] = []
let root: Root | undefined
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const savedCopy = (body: Record<string, unknown>, id: string): Brand => ({ ...(body as unknown as Brand), id, completeness: 70, gaps: [], updatedAt: '2026-12-17T05:00:00.000Z', updatedBy: 'Owner' })

type Routes = { list?: () => Response | Promise<Response>; save?: (method: string, body: Record<string, unknown>, id?: string) => Response; prompt?: () => Response | Promise<Response>; remove?: () => Response }
async function mount({ list = () => json({ brands: BRANDS, canEdit: true }), save, prompt = () => json({ prompt: '# Brand: Digdaya\nSuara: formal.' }), remove = () => json({ ok: true }) }: Routes = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/naya\//, '').replace(/\?.*$/, '')
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined
    calls.push({ method, path, body })
    if (method === 'GET' && path === 'brands') return list()
    if (method === 'GET' && /^brands\/[^/]+\/prompt$/.test(path)) return prompt()
    if (method === 'POST' && path === 'brands') return save ? save(method, body!) : json(savedCopy(body!, 'b_new'), 201)
    const id = /^brands\/([^/]+)$/.exec(path)?.[1]
    if (method === 'PUT' && id) return save ? save(method, body!, id) : json(savedCopy(body!, id))
    if (method === 'DELETE' && id) return remove()
    return json({ error: 'Tidak dikenal.' }, 404)
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  return host
}
async function render(me: Me = staff('Owner')) {
  await act(async () => { root!.render(<MeContext.Provider value={me}><Brands/></MeContext.Provider>) })
  await settle()
}
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }

beforeEach(() => {
  calls = []
  window.localStorage.clear()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0))
})
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

const text = () => document.body.textContent ?? ''
const buttonIn = (scope: ParentNode, label: string | RegExp) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => (typeof label === 'string' ? node.textContent?.trim() === label : label.test(node.textContent?.trim() ?? '')))
const button = (label: string | RegExp) => buttonIn(document, label)
const click = async (element: HTMLElement | undefined | null) => { expect(element).toBeTruthy(); await act(async () => { element!.click() }); await settle() }
const railItem = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.ny-brand-item')].find((node) => node.querySelector('.ny-brand-item-name')?.textContent === name)
const railNames = () => [...document.querySelectorAll('.ny-brand-item-name')].map((node) => node.textContent)
const title = () => document.querySelector('.ny-brand-title')?.textContent
const savebar = () => document.querySelector<HTMLElement>('.ny-brand-savebar')
const saveButton = () => buttonIn(savebar()!, /Simpan perubahan|Menyimpan/)!
const confirmBox = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((node) => node.classList.contains('ny-confirm'))
const sheet = () => document.querySelector<HTMLElement>('.ny-modal[data-variant="sheet"]')
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const field = <T extends HTMLElement = HTMLInputElement>(path: string) => document.querySelector<T>(`[data-field="${path}"]`)!

// Each case mounts the whole page with Radix; give a cold first mount room.
describe('Panduan Brand page (Fase 6A)', { timeout: 20_000 }, () => {
  it('opens for Owner, Admin and PM only (see.brands); an Employee is turned away', () => {
    const employee = staff('Employee', { allTasks: false, agents: false, calendar: false, usage: false, videos: false, jobs: false, ideas: false, brands: false }).can.see
    expect(canOpen('Brands', staff('Owner').can.see)).toBe(true)
    expect(canOpen('Brands', staff('Admin').can.see)).toBe(true)
    expect(canOpen('Brands', staff('PM', { videos: false }).can.see)).toBe(true)
    expect(canOpen('Brands', employee)).toBe(false)
    expect(navigation.filter((page) => canOpen(page, employee))).not.toContain('Brands')
  })

  it('has one hidden h1, a rail of brands and the seven sections, without legacy classes, glyphs or English', async () => {
    const host = await mount()
    await render()
    expect([...host.querySelectorAll('h1')].map((node) => [node.textContent, node.className])).toEqual([['Panduan Brand', 'ny-sr-only']])
    expect(host.querySelector('.page-title, .eyebrow, .brand-layout, .brand-editor, .card, .secondary-button, .primary-button, .form-error, .text-input, .select-label, .check-label')).toBeNull()
    expect(railNames()).toEqual(['Digdaya', 'Kopi Nusantara'])
    expect(railItem('Digdaya')!.getAttribute('aria-current')).toBe('true')
    expect(railItem('Digdaya')!.textContent).toContain('Utama')
    expect(railItem('Kopi Nusantara')!.textContent).toContain('55% lengkap')
    expect([...host.querySelectorAll('.ny-brand-section .ny-section-title')].map((node) => node.textContent)).toEqual([
      'Identitas perusahaan', 'Gaya bahasa', 'Layanan & industri', 'Kata wajib & dilarang', 'Klaim & angka yang boleh dipakai', 'Aset visual', 'Legal & portofolio',
    ])
    expect(host.querySelector('.ny-brand-meter')?.getAttribute('aria-label')).toBe('Kelengkapan 100%')
    // Bahasa, Sapaan and every claim status are Radix selects; no visible native <select>.
    const combos = [...host.querySelectorAll<HTMLElement>('[role="combobox"]')]
    expect(combos.map((node) => node.getAttribute('aria-label'))).toEqual(['Bahasa utama', 'Sapaan ke klien', 'Status klaim 1'])
    expect(combos[0]!.textContent).toContain('Indonesia')
    expect([...host.querySelectorAll('select')].filter((node) => node.getAttribute('aria-hidden') !== 'true')).toHaveLength(0)
    // Tone sliders say their value.
    const ranges = [...host.querySelectorAll<HTMLInputElement>('input[type="range"]')]
    expect(ranges.map((node) => node.getAttribute('aria-valuetext'))).toEqual(['3 dari 10, condong Formal', '5 dari 10, seimbang', '5 dari 10, seimbang'])
    expect(host.querySelector('.ny-brand-tone-value')?.textContent).toBe('3/10')
    // textContent glues neighbouring elements ("…defaultSapaan"), so no word boundaries here.
    expect(text()).not.toMatch(/[×✓✕☰↻+]|default|English|PENGATURAN/i)
  })

  it('tracks unsaved changes: Simpan only when dirty, a sticky bar with "Belum disimpan", and the browser asks before leaving', async () => {
    await mount()
    await render()
    expect(saveButton().disabled).toBe(true)
    expect(savebar()!.dataset.state).toBe('clean')
    expect(savebar()!.textContent).toContain('Semua perubahan tersimpan.')
    const leave = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }
    expect(leave()).toBe(false)

    await type(field('tagline'), 'Teknologi yang bekerja untuk Anda')
    expect(savebar()!.dataset.state).toBe('pending')
    expect(savebar()!.textContent).toContain('Belum disimpan')
    expect(saveButton().disabled).toBe(false)
    expect(leave()).toBe(true)

    await click(buttonIn(savebar()!, 'Batalkan perubahan'))
    expect(field('tagline').value).toBe('Teknologi yang bekerja')
    expect(saveButton().disabled).toBe(true)
    expect(leave()).toBe(false)
  })

  it('asks "Buang perubahan?" before switching brand or starting a new one with unsaved changes', async () => {
    await mount()
    await render()
    await type(field('name'), 'Digdaya Studio')
    await click(railItem('Kopi Nusantara'))
    const dialog = confirmBox()!
    expect(dialog.querySelector('.ny-modal-title')?.textContent).toBe('Buang perubahan?')
    expect(dialog.textContent).toContain('Perubahan pada Digdaya belum disimpan. Pindah brand dan buang perubahan itu?')
    await click(buttonIn(dialog, 'Kembali ke form'))
    expect(confirmBox()).toBeUndefined()
    expect(field('name').value).toBe('Digdaya Studio')

    await click(button('Brand baru'))
    expect(confirmBox()!.textContent).toContain('Buat brand baru dan buang perubahan itu?')
    await click(buttonIn(confirmBox()!, 'Buang perubahan'))
    expect(title()).toBe('Brand baru')
    expect(field('name').value).toBe('')
    // Clean: switching needs no question.
    await click(railItem('Kopi Nusantara'))
    expect(confirmBox()).toBeUndefined()
    expect(title()).toBe('Kopi Nusantara')
  })

  it('saves the whole brand with PUT, says so, and reads the list again', async () => {
    await mount()
    await render()
    await type(field('tagline'), 'Baru')
    await click(saveButton())
    const put = calls.find((call) => call.method === 'PUT')!
    expect(put.path).toBe('brands/b_dig')
    expect(Object.keys(put.body!).sort()).toEqual(Object.keys(EMPTY_BRAND).sort())
    expect(put.body!.tagline).toBe('Baru')
    expect(text()).toContain('Tersimpan. Berlaku untuk instruksi dan konten berikutnya.')
    expect(calls.filter((call) => call.method === 'GET' && call.path === 'brands').length).toBeGreaterThan(1)
    expect(saveButton().disabled).toBe(true)
  })

  it('blocks an empty claim row with an inline message and aria-invalid, without sending', async () => {
    await mount()
    await render()
    await click(button('Tambah klaim'))
    const added = field('claims.1.claim')
    expect(document.activeElement).toBe(added)
    await click(saveButton())
    expect(calls.some((call) => call.method === 'PUT')).toBe(false)
    expect(added.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(added.getAttribute('aria-describedby')!)?.textContent).toBe('Klaim ke-2 wajib diisi, atau hapus barisnya.')
    expect(savebar()!.querySelector('[role="alert"]')?.textContent).toBe('Ada 1 isian yang perlu diperbaiki sebelum disimpan.')
    await click(document.querySelector<HTMLButtonElement>('[aria-label="Hapus klaim 2"]'))
    await click(saveButton())
    expect(calls.some((call) => call.method === 'PUT')).toBe(false) // back to the saved state: nothing to save
  })

  it('checks hex colours as they are typed', async () => {
    await mount()
    await render()
    await type(field('colors.0'), '#12')
    expect(field('colors.0').getAttribute('aria-invalid')).toBe('true')
    expect(text()).toContain('Warna ke-1 harus kode hex 6 digit, mis. #1F6FEB.')
    await type(field('colors.0'), '#0B1F3A')
    expect(field('colors.0').getAttribute('aria-invalid')).toBeNull()
  })

  it('shows an API refusal (zod, English) in Indonesian', async () => {
    await mount({ save: () => json({ error: 'logoUrl: Link logo harus diawali http(s)://; services.0: Too big: expected string to have <=80 characters' }, 400) })
    await render()
    await type(field('fonts'), 'Inter')
    await click(saveButton())
    const alert = savebar()!.querySelector('[role="alert"]')!.textContent
    expect(alert).toBe('Belum tersimpan. Link logo harus diawali http:// atau https://. Layanan ke-1 terlalu panjang (maksimal 80 karakter).')
  })

  it('deletes after a danger ConfirmDialog with the old confirm() words', async () => {
    await mount()
    await render()
    await click(button('Hapus brand'))
    const dialog = confirmBox()!
    const question = `${dialog.querySelector('.ny-modal-title')?.textContent} ${dialog.querySelector('.ny-modal-description')?.textContent}`
    expect(question).toBe('Hapus brand Digdaya? Instruksi dan konten lama tetap ada, tapi tidak lagi memakai Panduan Brand ini.')
    expect(buttonIn(dialog, 'Hapus brand')!.className).toContain('ny-btn--danger')
    await click(buttonIn(dialog, 'Hapus brand'))
    expect(calls.find((call) => call.method === 'DELETE')?.path).toBe('brands/b_dig')
    expect(railNames()).toEqual(['Kopi Nusantara'])
    expect(title()).toBe('Kopi Nusantara')
  })

  it('opens "Pratinjau prompt AI" in a sheet: skeleton, then an error with Coba lagi, then the prompt to copy', async () => {
    let release: (response: Response) => void = () => {}
    let reads = 0
    await mount({ prompt: () => (++reads === 1 ? new Promise<Response>((resolve) => { release = resolve }) : json({ prompt: '# Brand: Digdaya\nSuara: formal.' })) })
    await render()
    await click(button('Pratinjau prompt AI'))
    expect(sheet()).toBeTruthy()
    expect(sheet()!.querySelector('.ny-modal-title')?.textContent).toBe('Pratinjau prompt AI')
    expect(sheet()!.textContent).toContain('Memuat prompt…')
    expect(sheet()!.querySelector('.ny-brand-prompt-skeleton')).toBeTruthy()
    expect(sheet()!.textContent).toContain('versi yang terakhir disimpan')
    await act(async () => { release(json({ error: 'Prompt sibuk.' }, 503)) })
    await settle()
    expect(sheet()!.querySelector('.ny-state[data-tone="danger"]')?.textContent).toContain('Prompt sibuk. (HTTP 503)')
    await click(buttonIn(sheet()!, 'Coba lagi'))
    expect(sheet()!.querySelector('pre.ny-brand-prompt-text')?.textContent).toBe('# Brand: Digdaya\nSuara: formal.')
    expect(buttonIn(sheet()!, 'Salin prompt')).toBeTruthy()
  })

  it('says in the sheet that unsaved changes are not in the preview', async () => {
    await mount()
    await render()
    await type(field('tagline'), 'Draf')
    await click(button('Pratinjau prompt AI'))
    expect(sheet()!.textContent).toContain('Perubahan di form yang belum disimpan tidak ikut')
  })

  it('is read-only when the API says canEdit is false', async () => {
    const host = await mount({ list: () => json({ brands: BRANDS, canEdit: false }) })
    await render()
    expect(button('Brand baru')).toBeUndefined()
    expect(button('Hapus brand')).toBeUndefined()
    expect(button('Tambah klaim')).toBeUndefined()
    expect(savebar()).toBeNull()
    expect(text()).toContain('Hanya Owner, Admin, dan PM yang bisa mengubah Panduan Brand.')
    const inputs = [...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.ny-brand-editor input, .ny-brand-editor textarea')]
    expect(inputs.length).toBeGreaterThan(8)
    expect(inputs.every((node) => node.disabled)).toBe(true)
    expect([...host.querySelectorAll('[role="combobox"]')].every((node) => node.hasAttribute('disabled') || node.getAttribute('data-disabled') !== null)).toBe(true)
    expect(host.querySelector('.ny-brand-tag-remove')).toBeNull()
    expect(button('Pratinjau prompt AI')).toBeTruthy()
  })

  it('keeps a new brand on screen when the refresh after saving fails (stale list)', async () => {
    let reads = 0
    await mount({ list: () => (++reads === 1 ? json({ brands: BRANDS, canEdit: true }) : json({ error: 'Penyegaran gagal.' }, 503)) })
    await render()
    await click(button('Brand baru'))
    expect(railItem('Brand baru')!.getAttribute('aria-current')).toBe('true')
    await type(field('name'), 'Toko Maju')
    await click(saveButton())
    expect(calls.find((call) => call.method === 'POST')?.body?.name).toBe('Toko Maju')
    expect(railNames()).toEqual(['Digdaya', 'Kopi Nusantara', 'Toko Maju'])
    expect(railItem('Toko Maju')!.getAttribute('aria-current')).toBe('true')
    expect(title()).toBe('Toko Maju')
    expect(text()).toContain('Gagal memuat ulang daftar brand. Menampilkan data terakhir.')
    expect(text()).toContain('Tersimpan. Berlaku untuk instruksi dan konten berikutnya.')
  })

  it('shows an empty state with "Buat brand pertama" instead of a bare form', async () => {
    await mount({ list: () => json({ brands: [], canEdit: true }) })
    await render()
    const state = document.querySelector('.ny-state')!
    expect(state.querySelector('.ny-state-title')?.textContent).toBe('Belum ada brand')
    expect(document.querySelector('.ny-brand-editor')).toBeNull()
    await click(buttonIn(state, 'Buat brand pertama'))
    expect(title()).toBe('Brand baru')
    await click(buttonIn(savebar()!, 'Batal'))
    expect(document.querySelector('.ny-state-title')?.textContent).toBe('Belum ada brand')
  })

  it('tells a read-only person who adds brands when there are none', async () => {
    await mount({ list: () => json({ brands: [], canEdit: false }) })
    await render()
    expect(document.querySelector('.ny-state')?.textContent).toContain('Owner, Admin, atau PM menambahkan brand di halaman ini.')
    expect(button('Buat brand pertama')).toBeUndefined()
  })

  it('shows skeletons while loading, and a StatePanel with Coba lagi when the list cannot be read', async () => {
    let reads = 0
    let release: (response: Response) => void = () => {}
    await mount({ list: () => (++reads === 1 ? new Promise<Response>((resolve) => { release = resolve }) : json({ brands: BRANDS, canEdit: true })) })
    await render()
    expect(document.querySelector('.ny-brand-layout[aria-busy="true"] .ny-skeleton')).toBeTruthy()
    expect(text()).toContain('Memuat Panduan Brand…')
    await act(async () => { release(json({ error: 'Brand sibuk.' }, 503)) })
    await settle()
    const state = document.querySelector('.ny-state[data-tone="danger"]')!
    expect(state.textContent).toContain('Panduan Brand belum bisa dimuat')
    expect(state.textContent).toContain('Brand sibuk. (HTTP 503)')
    await click(buttonIn(state, 'Coba lagi'))
    expect(railNames()).toEqual(['Digdaya', 'Kopi Nusantara'])
  })
})
