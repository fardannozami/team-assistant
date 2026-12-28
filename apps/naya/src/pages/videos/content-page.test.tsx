// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me, type Permissions } from '../../access.ts'
import { canOpen, navigation } from '../../routes.ts'
import { Content } from '../Content.tsx'
import type { Video, VideoSettings } from './video-model.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const NO_POSTS = { instagramStatus: null, instagramPermalink: null, instagramError: null, instagramPostedAt: null, facebookStatus: null, facebookPermalink: null, facebookError: null, facebookPostedAt: null, wordpressStatus: null, wordpressPermalink: null, wordpressError: null, wordpressPostedAt: null }
const video = (fields: Partial<Video> & Pick<Video, 'id' | 'kind' | 'topic' | 'status'>): Video => ({ durationSec: 0, notes: null, voiceover: true, title: null, caption: null, body: null, hashtags: null, error: null, fileBytes: null, createdAt: '2026-12-16T01:00:00.000Z', startedAt: null, finishedAt: null, createdBy: 'Raka Pratama', ...NO_POSTS, ...fields })

const VIDEOS: Video[] = [
  video({ id: 'v-running', kind: 'post', topic: 'Testimoni pelanggan', status: 'running', startedAt: '2026-12-16T01:00:00.000Z' }),
  video({ id: 'v-blog', kind: 'blog', topic: 'Panduan QRIS untuk warung', status: 'done', title: 'Panduan QRIS untuk Warung', caption: 'Biaya MDR dan cara daftar.', body: '## Cara daftar\nSiapkan KTP.', wordpressStatus: 'failed', wordpressError: 'Situs menolak permintaan (401).' }),
  video({ id: 'v-post', kind: 'post', topic: 'Promo akhir tahun', status: 'done', title: 'Diskon 20% Paket Website', caption: 'Tutup tahun dengan website baru!', hashtags: '#umkm', instagramStatus: 'published', instagramPermalink: 'https://www.instagram.com/p/DEMO/', instagramPostedAt: '2026-12-16T00:00:00.000Z', facebookStatus: 'failed', facebookError: 'Token akses Halaman kedaluwarsa.' }),
  video({ id: 'v-failed', kind: 'reel', topic: 'Tips foto produk', status: 'failed', durationSec: 60, error: 'Render HyperFrames gagal.' }),
]
const SETTINGS: VideoSettings = {
  voiceProvider: 'elevenlabs',
  voiceGender: 'female',
  keys: { gemini: { configured: true, hint: 'x9Qa' }, google: { configured: false, hint: null }, elevenlabs: { configured: true, hint: '7f3c' }, heygen: { configured: false, hint: null } },
  instagram: { connected: true, account: 'digdaya.studio', hint: 'Zx81', autoPost: false, available: false },
  facebook: { connected: true, account: 'Digdaya Studio', hint: 'Lm42', autoPost: true, available: true },
  wordpress: { connected: true, account: 'Blog Digdaya', hint: 'q8Rt', autoPost: false, available: true, url: 'https://blog.digdaya.test', username: 'naya-bot', postStatus: 'draft' },
  updatedAt: '2026-12-14T00:00:00.000Z',
  updatedBy: 'Raka Pratama',
}

const staff = (role: string, videos: boolean, extra: Partial<Permissions['see']> = {}): Me => ({
  user: { id: role, name: role, email: `${role}@digdaya.test`, role },
  can: { instruct: true, review: true, comment: true, manageAgents: videos, chat: [], see: { allTasks: true, agents: true, calendar: true, usage: true, videos, jobs: true, ideas: true, brands: true, ...extra } },
  agents: [],
  hermes: true,
})
const OWNER = staff('Owner', true)

type Call = { method: string; path: string; body?: Record<string, unknown> }
let calls: Call[] = []
let root: Root | undefined

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  calls = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} }))
})
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

/** `videos`/`settings`: a function answers each read in turn (to fail first and succeed on retry). */
async function mount({ videos = () => json({ videos: VIDEOS, fetchedAt: '2026-12-16T03:00:00.000Z' }), settings = () => json(SETTINGS), me = OWNER }: { videos?: () => Response; settings?: () => Response; me?: Me } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/naya\//, '').replace(/\?.*$/, '')
    const method = init?.method ?? 'GET'
    calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined })
    if (method === 'GET' && path === 'videos') return videos()
    if (method === 'GET' && path === 'videos/settings') return settings()
    if (method === 'GET' && path === 'brands') return json({ brands: [{ id: 'b-digdaya', name: 'Digdaya', isDefault: true }], canEdit: true })
    if (method === 'GET' && /^videos\/[^/]+\/file$/.test(path)) return new Response(new Blob(['x'], { type: 'image/jpeg' }), { status: 200 })
    if (method === 'PUT' && path === 'videos/settings') return json(SETTINGS)
    if (method === 'POST' && path === 'videos') return json({ id: 'v-new' }, 201)
    if (method === 'POST') return json({ ok: true })
    if (method === 'DELETE') return json({ ok: true })
    return json({ error: 'Tidak dikenal.' }, 404)
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root!.render(<MeContext.Provider value={me}><Content/></MeContext.Provider>) })
  await settle()
  return host
}
const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }

const text = () => document.body.textContent ?? ''
const buttonIn = (scope: ParentNode, label: string | RegExp) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => (typeof label === 'string' ? node.textContent?.trim() === label : label.test(node.textContent?.trim() ?? '')))
const click = async (element: HTMLElement | undefined | null) => { expect(element).toBeTruthy(); await act(async () => { element!.click() }); await settle() }
const titles = () => [...document.querySelectorAll('.ny-content-title')].map((node) => node.textContent)
const cardOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.ny-content-card')].find((node) => node.querySelector('.ny-content-title')?.textContent === title)!
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Konten page (Fase 5B)', () => {
  it('opens for Owner and Admin only (see.videos), as before', () => {
    const owner = staff('Owner', true).can.see
    const admin = staff('Admin', true).can.see
    const pm = staff('PM', false).can.see
    const employee = staff('Employee', false, { allTasks: false, agents: false, calendar: false, usage: false, jobs: false, ideas: false, brands: false }).can.see
    expect(canOpen('Content', owner)).toBe(true)
    expect(canOpen('Content', admin)).toBe(true)
    expect(canOpen('Content', pm)).toBe(false)
    expect(canOpen('Content', employee)).toBe(false)
    expect(navigation.filter((page) => canOpen(page, pm))).not.toContain('Content')
  })

  it('lays out the form and settings beside the list, with a hidden h1 and no autofocus on the topic', async () => {
    const host = await mount()
    expect([...host.querySelectorAll('h1')].map((node) => [node.textContent, node.className])).toEqual([['Konten', 'ny-sr-only']])
    const side = host.querySelector('.ny-content-layout > .ny-content-side')!
    expect(side.querySelector('#ny-content-form-title')?.textContent).toBe('Buat konten baru')
    expect(side.querySelector('#ny-settings-title')?.textContent).toBe('Pengaturan platform')
    expect(host.querySelector('.ny-content-layout > .ny-content-list #ny-content-list-title')?.textContent).toBe('Daftar konten')
    const topic = host.querySelector<HTMLTextAreaElement>('#ny-content-topic')!
    expect(topic.hasAttribute('autofocus')).toBe(false)
    expect(document.activeElement).not.toBe(topic)
    // Kind buttons: lucide icons, no emoji; the submit says "Buat Konten".
    const kinds = [...host.querySelectorAll<HTMLButtonElement>('.ny-kind-picker button')]
    expect(kinds.map((button) => button.textContent)).toEqual(['Blog', 'Post sosmed', 'Reels'])
    expect(kinds.every((button) => button.querySelector('svg'))).toBe(true)
    expect(kinds[0]!.getAttribute('aria-pressed')).toBe('true')
    expect(buttonIn(host, 'Buat Konten')?.type).toBe('submit')
    expect(text()).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿✓✕]/u)
  })

  it('keeps the settings as closed accordions with a status badge, unchanged when the kind changes', async () => {
    const host = await mount()
    const heads = () => [...host.querySelectorAll<HTMLButtonElement>('.ny-settings .ny-accordion-trigger')]
    expect(heads().map((button) => button.textContent)).toEqual(['Suara ReelsSiap', 'WordPressTerhubung', 'InstagramTerhubung · terbatas', 'FacebookTerhubung'])
    expect(heads().every((button) => button.getAttribute('aria-expanded') === 'false')).toBe(true)
    await click(buttonIn(host.querySelector('.ny-kind-picker')!, 'Reels'))
    expect(heads().map((button) => button.textContent)).toEqual(['Suara ReelsSiap', 'WordPressTerhubung', 'InstagramTerhubung · terbatas', 'FacebookTerhubung'])
    // Instagram cannot post from this server: its panel says why.
    await click(heads()[2])
    expect(host.querySelector('.ny-settings')!.textContent).toContain('API_PUBLIC_URL')
  })

  it('posts the same body as before, and asks for a topic of 3+ characters first', async () => {
    const host = await mount()
    await click(buttonIn(host.querySelector('.ny-kind-picker')!, 'Reels'))
    await click(buttonIn(host, 'Buat Konten'))
    expect(host.querySelector('#ny-content-topic-error')?.textContent).toBe('Topik minimal 3 karakter.')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    await type(host.querySelector<HTMLTextAreaElement>('#ny-content-topic')!, 'Cara balas chat pelanggan')
    await click(buttonIn(host.querySelector('[aria-labelledby="ny-content-duration-label"]')!, '60 detik'))
    await click(buttonIn(host, 'Buat Konten'))
    expect(calls.find((call) => call.method === 'POST' && call.path === 'videos')?.body).toEqual({ kind: 'reel', topic: 'Cara balas chat pelanggan', durationSec: 60, voiceover: true, brandId: 'b-digdaya' })
    expect(text()).toContain('Masuk antrean. Reels muncul di daftar konten setelah selesai dibuat.')
  })

  it('says when the settings cannot be read, and retries', async () => {
    let reads = 0
    const host = await mount({ settings: () => (++reads === 1 ? json({ error: 'Pengaturan sibuk.' }, 503) : json(SETTINGS)) })
    const panel = host.querySelector('.ny-settings .ny-state[data-tone="danger"]')!
    expect(panel.getAttribute('role')).toBe('alert')
    expect(panel.textContent).toContain('Pengaturan belum bisa dimuat')
    expect(panel.textContent).toContain('Pengaturan sibuk.')
    // No post buttons while the accounts are unknown.
    expect(buttonIn(host, /^Coba (kirim|posting) lagi/)).toBeUndefined()
    await click(buttonIn(panel, 'Coba lagi'))
    expect(host.querySelectorAll('.ny-settings .ny-accordion')).toHaveLength(4)
    expect(buttonIn(cardOf('Panduan QRIS untuk Warung'), 'Coba kirim lagi')).toBeTruthy()
  })

  it('shows a skeleton, then an error with a retry when the list fails', async () => {
    const markup = renderToStaticMarkup(<MeContext.Provider value={OWNER}><Content/></MeContext.Provider>)
    expect(markup).toContain('ny-content-card--skeleton')
    expect(markup).toContain('Memuat daftar konten')
    expect(markup).toContain('ny-settings-list--loading')
    let reads = 0
    const host = await mount({ videos: () => (++reads === 1 ? json({ error: 'Worker sibuk.' }, 503) : json({ videos: VIDEOS, fetchedAt: '2026-12-16T03:00:00.000Z' })) })
    const panel = host.querySelector('.ny-content-list .ny-state[data-tone="danger"]')!
    expect(panel.textContent).toContain('Daftar konten belum bisa dimuat')
    expect(panel.textContent).toContain('Worker sibuk.')
    await click(buttonIn(panel, 'Coba lagi'))
    expect(titles()).toEqual(['Testimoni pelanggan', 'Panduan QRIS untuk Warung', 'Diskon 20% Paket Website', 'Tips foto produk'])
  })

  it('tells an empty list apart from an empty filter result', async () => {
    let host = await mount({ videos: () => json({ videos: [], fetchedAt: '2026-12-16T03:00:00.000Z' }) })
    expect(host.querySelector('.ny-content-list .ny-state')?.textContent).toContain('Belum ada konten')
    await click(buttonIn(host, 'Tulis topik pertama'))
    expect(document.activeElement).toBe(host.querySelector('#ny-content-topic'))
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()

    host = await mount()
    await type(host.querySelector<HTMLInputElement>('#ny-content-search')!, 'tidak-ada-yang-cocok')
    expect(host.querySelector('.ny-list-empty')?.textContent).toContain('Tidak ada konten yang cocok dengan filter saat ini.')
    expect(host.querySelector('.ny-content-list .ny-state')).toBeNull()
    await click(buttonIn(host.querySelector('.ny-list-empty')!, 'Reset filter'))
    expect(titles()).toHaveLength(4)
  })

  it('searches topic, title and caption, and filters by kind, status and platform with chips', async () => {
    const host = await mount()
    const search = host.querySelector<HTMLInputElement>('#ny-content-search')!
    await type(search, 'website baru') // caption only
    expect(titles()).toEqual(['Diskon 20% Paket Website'])
    expect(host.querySelector('.ny-content-count')?.textContent).toBe('1 dari 4')
    await type(search, '')

    await click(buttonIn(host.querySelector('.ny-pagebar')!, /^Filter/))
    const panel = document.querySelector<HTMLElement>('[aria-label="Filter konten"]')!
    expect([...panel.querySelectorAll('legend')].map((node) => node.textContent)).toEqual(['Jenis', 'Status', 'Platform'])
    const option = (label: string) => [...panel.querySelectorAll<HTMLLabelElement>('label')].find((node) => node.textContent === label)!.querySelector('input')!
    expect([...panel.querySelectorAll('fieldset')[1]!.querySelectorAll('.ny-check-text')].map((node) => node.textContent)).toEqual(['Antrean', 'Diproses', 'Selesai', 'Gagal'])
    await click(option('Gagal'))
    expect(titles()).toEqual(['Tips foto produk'])
    await click(option('Gagal'))
    await click(option('Instagram'))
    expect(titles()).toEqual(['Diskon 20% Paket Website'])
    await click(option('Blog'))
    expect(titles()).toEqual([])
    const chips = [...host.querySelectorAll('.ny-chips .ny-chip-label')].map((node) => node.textContent)
    expect(chips).toEqual(['Jenis Blog', 'Platform Instagram'])
    await click(buttonIn(host.querySelector('.ny-chips')!, 'Reset semua'))
    expect(titles()).toHaveLength(4)
  })

  it('asks with ConfirmDialog (danger) before deleting, never window.confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const host = await mount()
    await click(buttonIn(cardOf('Tips foto produk'), 'Hapus'))
    const box = dialog()!
    expect(box.textContent).toContain('Hapus reels ini?')
    expect(box.textContent).toContain('Tips foto produk')
    expect(document.activeElement?.textContent).toBe('Batal')
    const confirmButton = buttonIn(box, 'Hapus')!
    expect(confirmButton.className).toContain('ny-btn--danger')
    await click(confirmButton)
    expect(calls.some((call) => call.method === 'DELETE' && call.path === 'videos/v-failed')).toBe(true)
    expect(dialog()).toBeNull()
    expect(confirm).not.toHaveBeenCalled()
    expect(host).toBeTruthy()
  })

  it('confirms a repost after a failed post, and cancels without posting', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await mount()
    const post = cardOf('Diskon 20% Paket Website')
    expect(post.textContent).toContain('Facebook: Token akses Halaman kedaluwarsa.')
    await click(buttonIn(post, 'Coba posting lagi'))
    expect(dialog()?.textContent).toContain('Posting ulang ke Facebook?')
    await click(buttonIn(dialog()!, 'Batal'))
    expect(calls.some((call) => call.method === 'POST')).toBe(false)

    await click(buttonIn(post, 'Coba posting lagi'))
    await click(buttonIn(dialog()!, 'Posting lagi'))
    expect(calls.some((call) => call.method === 'POST' && call.path === 'videos/v-post/facebook')).toBe(true)
    expect(dialog()).toBeNull()

    const blog = cardOf('Panduan QRIS untuk Warung')
    await click(buttonIn(blog, 'Coba kirim lagi'))
    expect(dialog()?.textContent).toContain('Pengiriman sebelumnya gagal. Pastikan artikel ini belum muncul di WordPress')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps every finished-content feature, in Indonesian with lucide icons', async () => {
    const host = await mount()
    const blog = cardOf('Panduan QRIS untuk Warung')
    expect(blog.querySelector('.ny-content-title')?.getAttribute('title')).toBe('Panduan QRIS untuk Warung')
    expect(blog.querySelector('.md.ny-prose')).not.toBeNull()
    for (const label of ['Baca', 'Markdown', 'Salin teks', 'Unduh .md', 'Unduh JPG']) expect(blog.textContent).toContain(label)
    await click(buttonIn(blog, 'Markdown'))
    expect(blog.querySelector('.ny-content-source')?.textContent).toContain('# Panduan QRIS untuk Warung')
    const post = cardOf('Diskon 20% Paket Website')
    const link = post.querySelector<HTMLAnchorElement>('a.ny-content-link')!
    expect(link.textContent).toContain('Buka di Instagram')
    expect(link.querySelector('svg')).not.toBeNull()
    expect(buttonIn(post, 'Salin caption + hashtag')).toBeTruthy()
    // Open every settings panel: no English left over (G-20).
    for (const head of [...host.querySelectorAll<HTMLButtonElement>('.ny-settings .ny-accordion-trigger')]) await click(head)
    const settings = host.querySelector('.ny-settings')!
    await click(buttonIn(settings, 'Ganti kunci'))
    for (const button of [...settings.querySelectorAll<HTMLButtonElement>('button')].filter((node) => node.textContent === 'Ganti token')) await click(button)
    const page = text()
    for (const word of ['Kunci API', 'Token akses Instagram', 'Halaman Facebook', 'Status publikasi', 'Draf (dicek dulu di wp-admin)']) expect(page).toContain(word)
    for (const banned of ['Access token', 'access token', 'API key', 'upload', 'Draft (', 'Status post', 'Username', '↗', '✓']) expect(page).not.toContain(banned)
  })

  it('focuses the search on "/"', async () => {
    const host = await mount()
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })) })
    expect(document.activeElement).toBe(host.querySelector('#ny-content-search'))
  })

  it('sends the saved publish status when the WordPress account is changed, so the API checks the right rights (edge case)', async () => {
    const host = await mount({ settings: () => json({ ...SETTINGS, wordpress: { ...SETTINGS.wordpress, postStatus: 'publish' } }) })
    const settings = host.querySelector<HTMLElement>('.ny-settings')!
    await click([...settings.querySelectorAll<HTMLButtonElement>('.ny-accordion-trigger')].find((node) => node.textContent?.startsWith('WordPress')))
    await click(buttonIn(settings, 'Ganti akun'))
    await type(settings.querySelector<HTMLInputElement>('#ny-wordpress-url')!, 'https://blog-baru.digdaya.test')
    await type(settings.querySelector<HTMLInputElement>('#ny-wordpress-username')!, 'editor-baru')
    await type(settings.querySelector<HTMLInputElement>('#ny-wordpress-password')!, 'abcd efgh ijkl mnop')
    await click(buttonIn(settings, 'Hubungkan'))
    expect(calls.find((call) => call.method === 'PUT' && call.path === 'videos/settings')?.body).toEqual({
      wordpressUrl: 'https://blog-baru.digdaya.test', wordpressUsername: 'editor-baru', wordpressAppPassword: 'abcd efgh ijkl mnop', wordpressPostStatus: 'publish',
    })
  })
})
