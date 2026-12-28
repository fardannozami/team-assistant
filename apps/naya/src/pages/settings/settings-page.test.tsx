// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MeContext, type Me, type NayaAgent, type Permissions } from '../../access.ts'
import { DAILY_URL } from '../../api.ts'
import { App } from '../../App.tsx'
import { ThemeProvider, useTheme } from '../../theme-context.ts'
import { Settings } from '../Settings.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

type Role = 'Owner' | 'Admin' | 'PM' | 'Employee'
const AGENTS: NayaAgent[] = [
  { profile: 'naya', displayName: 'Naya', description: 'Lead tim AI: memecah instruksi dan membagi ke agent spesialis.', chatRoles: ['Owner', 'Admin', 'PM'], isLead: true, hasKey: true },
  { profile: 'default', displayName: 'Asisten Umum', description: 'Orkestrator utama.', chatRoles: ['Owner', 'Admin', 'PM', 'Employee'], isLead: false, hasKey: true },
  { profile: 'pm', displayName: 'PM', description: null, chatRoles: [], isLead: false, hasKey: false },
]
// Same matrix and chat rule as mock/world.ts (§3.5).
function meFor(role: Role, over: Partial<Me> = {}, user: Partial<Me['user']> = {}): Me {
  const staff = role !== 'Employee'
  const admin = role === 'Owner' || role === 'Admin'
  const can: Permissions = {
    instruct: staff, review: staff, comment: true, manageAgents: admin,
    chat: AGENTS.filter((agent) => agent.hasKey && agent.chatRoles.includes(role)).map((agent) => agent.profile),
    see: { allTasks: staff, agents: staff, calendar: staff, usage: staff, videos: admin, jobs: staff, ideas: staff, brands: staff },
  }
  return { user: { id: `u-${role}`, name: `${role} Satu`, email: `${role.toLowerCase()}@digdaya.test`, role, employeeId: `e-${role}`, lead: null, ...user }, can, agents: AGENTS, hermes: true, ...over }
}

let root: Root | undefined
let host: HTMLElement
beforeEach(() => {
  window.localStorage.clear()
  delete document.documentElement.dataset.theme
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren(); window.location.hash = '' })

const render = async (me: Me) => { await act(async () => { root!.render(<MeContext.Provider value={me}><ThemeProvider><Settings/></ThemeProvider></MeContext.Provider>) }) }
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }
const text = () => host.textContent ?? ''
const card = (title: string) => [...host.querySelectorAll<HTMLElement>('.ny-prefs-card')].find((node) => node.querySelector('.ny-prefs-title')?.textContent === title)!
const group = (title: string) => [...host.querySelectorAll<HTMLElement>('.ny-prefs-group')].find((node) => node.querySelector('h3')?.textContent === title)!
const allowedIn = (title: string) => [...group(title).querySelectorAll('.ny-prefs-cap')].filter((item) => item.hasAttribute('data-allowed')).length
const themeButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.ny-prefs-segment button')].find((node) => node.textContent === label)!
const manageLink = () => host.querySelector<HTMLAnchorElement>('.ny-prefs-manage a')
const chatChips = () => [...card('Akun & Hak Akses').querySelectorAll('.ny-prefs-row--chat .ny-prefs-chip')].map((node) => node.textContent)

describe('Pengaturan page', () => {
  it('uses the redesign container: ny-page--settings, an sr-only h1 and three cards', async () => {
    await render(meFor('Owner'))
    expect(host.querySelector('.ny-page.ny-page--settings')).toBeTruthy()
    const h1 = host.querySelector('h1')!
    expect(h1.textContent).toBe('Pengaturan')
    expect(h1.className).toBe('ny-sr-only')
    expect([...host.querySelectorAll('.ny-prefs-title')].map((node) => node.textContent)).toEqual(['Tampilan', 'Akun & Hak Akses', 'Tim AI'])
    // No legacy hero, eyebrow, card or glyphs.
    expect(host.querySelector('.page-title, .eyebrow, .card, .settings-card, .badge')).toBeNull()
    expect(text()).not.toMatch(/[✓✕—]/)
  })

  it('shows the profile header: avatar, name as h2, role badge, PIC indicator, email and the daily note', async () => {
    await render(meFor('Owner'))
    const account = card('Akun & Hak Akses')
    expect(account.querySelector('.ny-ui-avatar')?.textContent).toBe('OS')
    expect(account.querySelector('h2')?.textContent).toBe('Owner Satu')
    const role = [...account.querySelectorAll<HTMLElement>('.ny-prefs-profile-name .ny-badge')].find((node) => node.textContent?.includes('Owner'))!
    expect(role.dataset.tone).toBe('success')
    expect(account.textContent).toContain('Bisa menjadi PIC')
    expect(account.querySelector('.ny-prefs-email')?.textContent).toBe('owner@digdaya.test')
    expect(account.textContent).toContain('Naya memakai akun daily; peran diatur di daily (Pengaturan › Pengguna).')
  })

  it.each([
    ['Owner', 4, 8, true, ['Naya', 'Asisten Umum'], 'success'],
    ['Admin', 4, 8, true, ['Naya', 'Asisten Umum'], 'info'],
    ['PM', 3, 7, false, ['Naya', 'Asisten Umum'], 'warning'],
    ['Employee', 1, 0, false, ['Asisten Umum'], 'neutral'],
  ] as const)('%s: capabilities, chat and the daily link follow me.can', async (role, actions, views, manage, chat, tone) => {
    await render(meFor(role))
    expect(allowedIn('Aksi')).toBe(actions)
    expect(allowedIn('Akses Halaman')).toBe(views)
    expect(group('Aksi').querySelectorAll('.ny-prefs-cap')).toHaveLength(4)
    expect(group('Akses Halaman').querySelectorAll('.ny-prefs-cap')).toHaveLength(8)
    // Every row has an icon and spoken text; Check for allowed, Minus for not allowed.
    expect(host.querySelectorAll('.ny-prefs-cap[data-allowed] .lucide-check')).toHaveLength(actions + views)
    expect(host.querySelectorAll('.ny-prefs-cap:not([data-allowed]) .lucide-minus')).toHaveLength(12 - actions - views)
    expect(host.querySelectorAll('.ny-prefs-cap .ny-sr-only')).toHaveLength(12)
    expect(Boolean(manageLink())).toBe(manage)
    expect(chatChips()).toEqual(chat)
    expect(host.querySelector<HTMLElement>('.ny-prefs-profile-name .ny-badge')?.dataset.tone).toBe(tone)
  })

  it('lists manageAgents and the G-19 copy (Kalender and Pemakaian live in Kantor)', async () => {
    await render(meFor('PM'))
    const manage = [...group('Aksi').querySelectorAll('.ny-prefs-cap')].find((item) => item.textContent?.includes('Mengelola agent AI di daily'))!
    expect(manage.hasAttribute('data-allowed')).toBe(false)
    expect(manage.textContent).toContain('Tidak diizinkan')
    expect(text()).toContain('Melihat Kalender di Kantor')
    expect(text()).toContain('Melihat Pemakaian di Kantor')
    expect(text()).not.toMatch(/Membuka (Kalender|Pemakaian)/)
  })

  it('links Owner/Admin to daily › Pengaturan › AI in a new tab', async () => {
    await render(meFor('Admin'))
    const link = manageLink()!
    expect(link.getAttribute('href')).toBe(`${DAILY_URL}/?page=ai`)
    expect(link.target).toBe('_blank')
    expect(link.rel).toBe('noopener noreferrer')
    expect(link.className).toBe('ny-btn')
    expect(link.textContent).toBe('Atur di daily › Pengaturan › AI (buka di tab baru)')
    expect(link.querySelector('.lucide-arrow-up-right')).toBeTruthy()
    expect(link.querySelector('.ny-sr-only')?.textContent).toBe(' (buka di tab baru)')
    expect(card('Tim AI').textContent).toContain('Agent, kunci API Hermes, dan token MCP diatur di daily.')
    expect(text()).not.toContain('API key')
  })

  it('maps chat profile ids to display names and falls back to the id', async () => {
    const me = meFor('Owner')
    await render({ ...me, can: { ...me.can, chat: ['default', 'ghost'] } })
    expect(chatChips()).toEqual(['Asisten Umum', 'ghost'])
  })

  it('shows each registered agent: name, profile, description, Lead, missing key and chat roles', async () => {
    await render(meFor('Owner'))
    const items = [...card('Tim AI').querySelectorAll<HTMLElement>('.ny-prefs-agent')]
    expect(items.map((item) => item.querySelector('h3')?.textContent)).toEqual(['Naya', 'Asisten Umum', 'PM'])
    const [naya, , pm] = items
    expect(naya.querySelector('.ny-prefs-agent-profile')?.textContent).toBe('Profil: naya')
    expect(naya.querySelector('.ny-prefs-agent-desc')?.textContent).toContain('Lead tim AI')
    expect([...naya.querySelectorAll('.ny-prefs-agent-head .ny-badge')].map((node) => node.textContent)).toEqual(['Lead'])
    expect([...naya.querySelectorAll('.ny-prefs-agent-roles .ny-prefs-chip')].map((node) => node.textContent)).toEqual(['Owner', 'Admin', 'PM'])
    const key = pm.querySelector<HTMLElement>('.ny-prefs-agent-head .ny-badge')!
    expect(key.textContent).toBe('Kunci API belum diisi')
    expect(key.dataset.tone).toBe('warning')
    expect(pm.querySelector('.ny-prefs-agent-desc')).toBeNull()
    expect(pm.querySelector('.ny-prefs-agent-roles')?.textContent).toContain('Belum ada peran')
  })

  it('edge cases: no agents, no role, Hermes off, nothing to chat with', async () => {
    const me = meFor('Employee', { agents: [], hermes: false }, { role: null, employeeId: null })
    await render({ ...me, can: { ...me.can, chat: [] } })
    expect(card('Tim AI').textContent).toContain('Belum ada agent yang didaftarkan.')
    expect(card('Tim AI').querySelector('.ny-prefs-card-head .ny-badge')?.textContent).toBe('Hermes belum terhubung')
    const role = host.querySelector<HTMLElement>('.ny-prefs-profile-name .ny-badge')!
    expect(role.textContent).toBe('Peran: Tanpa peran')
    expect(role.dataset.tone).toBe('neutral')
    expect(text()).not.toContain('Bisa menjadi PIC')
    expect(card('Akun & Hak Akses').querySelector('.ny-prefs-row--chat')?.textContent).toContain('Tidak tersedia')
    expect(manageLink()).toBeNull()
  })

  it('shows no Hermes badge while Hermes is connected, and the lead badge for a team lead', async () => {
    await render(meFor('Employee', {}, { name: 'Ayu Lestari', lead: 'design' }))
    expect(text()).not.toContain('Hermes belum terhubung')
    expect([...host.querySelectorAll('.ny-prefs-profile-name .ny-badge')].map((node) => node.textContent)).toEqual(['Peran: Employee', 'Lead desain', 'Bisa menjadi PIC'])
  })

  it('keeps a long email whole, inside the shrinkable profile column', async () => {
    const email = 'nama.yang.sangat.panjang.sekali.untuk.pengujian.tampilan@divisi-kreatif-digdaya-indonesia.test'
    await render(meFor('Owner', {}, { email }))
    expect(host.querySelector('.ny-prefs-email')?.textContent).toBe(email)
    // Wrapping itself (overflow-wrap: anywhere, no page overflow at 375px) is checked in the headless browser (§7, 6B).
    expect(host.querySelector('.ny-prefs-email')?.closest('.ny-prefs-profile-text')).toBeTruthy()
  })
})

describe('ThemeContext', () => {
  it('Terang/Gelap set the theme, the data-theme attribute and the stored choice', async () => {
    await render(meFor('Owner'))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(themeButton('Terang').getAttribute('aria-pressed')).toBe('true')
    expect(themeButton('Gelap').getAttribute('aria-pressed')).toBe('false')
    expect(themeButton('Terang').querySelector('.lucide-sun')).toBeTruthy()
    expect(themeButton('Gelap').querySelector('.lucide-moon')).toBeTruthy()
    await act(async () => { themeButton('Gelap').click() })
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem('naya.theme')).toBe('dark')
    expect(themeButton('Gelap').getAttribute('aria-pressed')).toBe('true')
    // Picking the current theme again keeps it (setTheme is not a toggle).
    await act(async () => { themeButton('Gelap').click() })
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(host.querySelectorAll('.ny-prefs-segment button')).toHaveLength(2)
  })

  it('starts from the stored choice', async () => {
    window.localStorage.setItem('naya.theme', 'dark')
    await render(meFor('Owner'))
    expect(themeButton('Gelap').getAttribute('aria-pressed')).toBe('true')
  })

  it('throws outside ThemeProvider instead of drifting with a second state', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    function Probe() { useTheme(); return null }
    expect(() => act(() => { root!.render(<Probe/>) })).toThrow(/ThemeProvider/)
  })

  it('keeps the top bar toggle and Pengaturan in sync inside the real App shell', async () => {
    window.location.hash = '#/settings'
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0))
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (/\/naya\/me$/.test(url)) return new Response(JSON.stringify(meFor('Owner')), { status: 200, headers: { 'content-type': 'application/json' } })
      return new Response(JSON.stringify({ error: 'mati' }), { status: 503, headers: { 'content-type': 'application/json' } })
    }))
    await act(async () => { root!.render(<App/>) })
    await settle()
    const toggle = document.querySelector<HTMLButtonElement>('[data-ny-theme-toggle]')!
    expect(document.querySelector('.ny-header-page')?.textContent).toBe('Pengaturan')
    expect(document.querySelector('main')?.className).toContain('ny-main--flush')
    expect(toggle.getAttribute('aria-label')).toBe('Ganti ke mode gelap')

    await act(async () => { toggle.click() })
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(themeButton('Gelap').getAttribute('aria-pressed')).toBe('true')
    expect(toggle.getAttribute('aria-label')).toBe('Ganti ke mode terang')

    await act(async () => { themeButton('Terang').click() })
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(toggle.getAttribute('aria-label')).toBe('Ganti ke mode gelap')
    expect(themeButton('Terang').getAttribute('aria-pressed')).toBe('true')
  })
})
