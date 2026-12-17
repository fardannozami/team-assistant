// @vitest-environment happy-dom
import { NAYA_ROSTER } from '@repo/shared/naya-roster'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OfficeStation, RuntimeSnapshot } from '../../types.ts'
import { Agents } from '../Agents.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const RUNTIME: RuntimeSnapshot = {
  profiles: { availability: 'available', data: [{ name: 'naya', model: 'gemini-3.5-flash', gateway: 'Running' }, { name: 'ceo', model: 'gemini-3.5-flash-lite', gateway: 'Stopped' }, { name: 'pm', model: 'gemini-3.5-flash-lite', gateway: 'Unknown' }] },
  openCode: { availability: 'available', data: '1.14.2' },
  claudeCode: { availability: 'available', data: '2.1.12 (Claude Code)' },
  fetchedAt: '2026-12-16T03:00:00.000Z',
}
const station = (id: string, name: string, state: OfficeStation['state'], extra: Partial<OfficeStation> = {}): OfficeStation => ({ id, name, role: '', room: 'Workspace', roomPosition: 'desk', state, currentTask: '', recentActivity: '', activity: '', seat: 1, provenance: '', freshness: '', ...extra })
const STATIONS = [station('naya', 'Naya', 'Working', { activity: 'Riset prospek' }), station('ceo', 'CEO', 'Idle', { privacy: 'locked' })]

let root: Root | undefined
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.replaceChildren() })

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

async function mount(props: Parameters<typeof Agents>[0], { officeFails = false, stations = STATIONS }: { officeFails?: boolean; stations?: OfficeStation[] } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('/naya/office')) return officeFails ? json({ error: 'Kantor sibuk.' }, 503) : json({ stations, summary: {}, fetchedAt: RUNTIME.fetchedAt })
    return json({ error: 'Tidak dikenal.' }, 404)
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root!.render(<Agents {...props}/>) })
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  return host
}

const text = (host: HTMLElement) => host.textContent ?? ''
const titles = (host: HTMLElement) => [...host.querySelectorAll('.ny-agent-title')].map((node) => node.textContent)

describe('Agent page (Fase 5A)', () => {
  it('keeps the loading contract: "Memuat", a skeleton, no runtime placeholders', () => {
    const markup = renderToStaticMarkup(<Agents runtime={null} pending/>)
    expect(markup).toContain('Memuat')
    expect(markup).toContain('ny-agent-card--skeleton')
    expect(markup).not.toContain('Not Available')
    expect(markup).not.toContain('Unknown')
    // The roster does not depend on the runtime, so it shows while the agents load.
    expect(markup).toContain('Roster Agent Naya')
  })

  it('shows every agent with Indonesian labels and the two Coder cards told apart', async () => {
    const host = await mount({ runtime: RUNTIME, fetchedAt: RUNTIME.fetchedAt, onRefresh: () => {} })
    expect(titles(host)).toEqual(['Naya', 'CEO', 'pm', 'Coder · OpenCode', 'Coder · Claude Code'])
    expect(host.querySelector('h1')?.textContent).toBe('Agent')
    expect(host.querySelector('h1')?.className).toContain('ny-sr-only')
    const page = text(host)
    for (const label of ['Gerbang', 'Berjalan', 'Berhenti', 'Tidak diketahui', 'Alat CLI · OpenCode', 'Tidak ada (alat CLI)', 'Bekerja', 'Riset prospek', 'Terkunci']) expect(page).toContain(label)
    for (const banned of ['Gateway', 'tool CLI', 'Unknown', 'Not Available', 'Input \u2192 output', '\u{1F512}']) expect(page).not.toContain(banned)
    expect(host.querySelector('.ny-agent-lock svg')).not.toBeNull()
    expect(host.querySelectorAll('.ny-agent-grid > .ny-agent-card')).toHaveLength(5)
  })

  it('lays the roster out as a table with every agent and its contract', async () => {
    const host = await mount({ runtime: RUNTIME })
    const rows = host.querySelectorAll('.ny-roster-table tbody tr')
    expect(rows).toHaveLength(NAYA_ROSTER.length)
    expect([...host.querySelectorAll('.ny-roster-table th')].map((th) => th.textContent)).toEqual(['Kode', 'Agent', 'Masukan & Keluaran', 'PIC', 'Status'])
    expect(host.querySelectorAll('.ny-roster-table tbody tr:not([data-available])')).toHaveLength(NAYA_ROSTER.filter((agent) => !agent.available).length)
    expect(text(host)).toContain(`${NAYA_ROSTER.filter((agent) => agent.available).length} aktif dari ${NAYA_ROSTER.length}`)
  })

  it('stacks the roster as cards on phones', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 767px)', media: query, addEventListener: () => {}, removeEventListener: () => {} }))
    const host = await mount({ runtime: RUNTIME })
    expect(host.querySelector('.ny-roster-table')).toBeNull()
    expect(host.querySelectorAll('.ny-roster-list > .ny-roster-item')).toHaveLength(NAYA_ROSTER.length)
    expect(text(host.querySelector('.ny-roster-item')!)).toContain('Masukan')
  })

  it('says plainly when the API cannot be reached, with a retry, instead of blaming hermes', async () => {
    const onRefresh = vi.fn()
    const host = await mount({ runtime: null, failure: 'API daily tidak bisa dihubungi. Coba lagi sebentar lagi.', onRefresh })
    const panel = host.querySelector('.ny-state[data-tone="danger"]')!
    expect(panel.getAttribute('role')).toBe('alert')
    expect(panel.textContent).toContain('Daftar agent belum bisa dimuat')
    expect(panel.textContent).toContain('API daily tidak bisa dihubungi')
    expect(text(host)).not.toContain('PATH')
    const retry = [...panel.querySelectorAll('button')].find((button) => button.textContent === 'Coba lagi')!
    await act(async () => { retry.click() })
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(text(host)).toContain('Roster Agent Naya')
  })

  it('says what each agent is doing in Indonesian, without the state twice (Bug #3)', async () => {
    const host = await mount({ runtime: RUNTIME }, { stations: [
      station('naya', 'Naya', 'Reviewing', { activity: 'Reviewing: Draf artikel Q4' }),
      station('ceo', 'CEO', 'Idle', { activity: 'On a break · gateway stopped' }),
      station('pm', 'PM', 'Working', { activity: 'Kanban: Riset prospek' }),
      station('opencode', 'Coder', 'Working', { activity: 'Using tools' }),
      station('claude-code', 'Coder', 'Idle', { activity: 'On a break' }),
    ] })
    const inOffice = [...host.querySelectorAll('.ny-agent-props > div:last-child dd')].map((node) => node.textContent)
    expect(inOffice).toEqual(['Mereview · Draf artikel Q4', 'Santai · Sedang istirahat · gerbang berhenti', 'Bekerja · Mengerjakan: Riset prospek', 'Bekerja · Memakai alat', 'Santai · Sedang istirahat'])
    const page = text(host)
    for (const english of ['Reviewing', 'On a break', 'gateway stopped', 'Kanban:', 'Using tools', 'Mereview · Mereview']) expect(page).not.toContain(english)
  })

  it('marks stale data in the toolbar and a banner', async () => {
    const host = await mount({ runtime: RUNTIME, fetchedAt: RUNTIME.fetchedAt, stale: true, onRefresh: () => {} })
    expect(host.querySelector('.ny-pagebar-refresh[data-state="stale"]')).not.toBeNull()
    expect(host.querySelector('.ny-banner[data-tone="warning"]')?.textContent).toContain('Gagal memuat ulang daftar agent')
    expect(titles(host)).toHaveLength(5)
  })

  it('keeps the cards when the office cannot be read, with a quiet notice', async () => {
    const host = await mount({ runtime: RUNTIME }, { officeFails: true })
    expect(titles(host)).toHaveLength(5)
    expect(host.querySelector('.ny-banner[role="status"]')?.textContent).toContain('Status kehadiran di Kantor sementara tidak tersedia')
    expect(text(host)).toContain('Belum terbaca')
  })

  it('explains an empty server, unreadable profiles and a missing tool', async () => {
    const empty: RuntimeSnapshot = { ...RUNTIME, profiles: { availability: 'available', data: [] }, openCode: { availability: 'unavailable', data: '' }, claudeCode: undefined }
    let host = await mount({ runtime: empty })
    expect(text(host)).toContain('Belum ada agent')
    expect(text(host)).toContain('OpenCode tidak terdeteksi di server')
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()

    host = await mount({ runtime: { ...RUNTIME, profiles: { availability: 'unavailable', data: [] } } })
    expect(host.querySelector('.ny-state[data-tone="warning"]')?.textContent).toContain('Profil Hermes tidak terbaca')
    expect(titles(host)).toEqual(['Coder · OpenCode', 'Coder · Claude Code'])
  })

  it('searches cards and roster together, with a chip and an empty result', async () => {
    const host = await mount({ runtime: RUNTIME })
    const search = host.querySelector<HTMLInputElement>('#ny-agents-search')!
    const type = async (value: string) => {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(search, value)
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    await type('claude')
    expect(titles(host)).toEqual(['Coder · Claude Code'])
    expect(host.querySelector('.ny-chips')?.textContent).toContain('Kata kunci "claude"')
    await type('zzz-tidak-ada')
    expect(text(host)).toContain('Tidak ada agent yang cocok dengan filter saat ini.')
    expect(text(host)).toContain('Tidak ada agent roster yang cocok dengan filter saat ini.')
  })

  it('focuses the search on "/"', async () => {
    const host = await mount({ runtime: RUNTIME })
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })) })
    expect(document.activeElement).toBe(host.querySelector('#ny-agents-search'))
  })
})
