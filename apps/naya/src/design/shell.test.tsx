import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DAILY_URL } from '../api.ts'
import { navigation } from '../routes.ts'
import { initialsOf, syncStatus } from './shell-model.ts'
import { AppHeader, NavDrawer } from './shell.tsx'

const user = { name: 'Raka Pratama', email: 'raka@digdaya.test', role: 'Owner' }
const noop = () => {}

describe('shell helpers', () => {
  it('turns a name into initials', () => {
    expect(initialsOf('Raka Pratama')).toBe('RP')
    expect(initialsOf('  sinta  ')).toBe('S')
    expect(initialsOf('Rizky Adi Firmansyah')).toBe('RF')
    expect(initialsOf('')).toBe('?')
  })

  it('describes the dashboard connection in Indonesian', () => {
    const time = () => '10.32'
    expect(syncStatus({ status: 'pending' }, time)).toEqual({ state: 'pending', label: 'Menghubungkan…' })
    expect(syncStatus({ status: 'ready', data: { fetchedAt: 'x' } }, time)).toEqual({ state: 'ok', label: 'Sinkron 10.32' })
    expect(syncStatus({ status: 'ready', data: { fetchedAt: 'x' }, stale: true }, time)).toEqual({ state: 'stale', label: 'Sinkron 10.32 · data lama' })
    expect(syncStatus({ status: 'failed', httpStatus: 503 }, time)).toEqual({ state: 'failed', label: 'API tidak tersedia' })
  })
})

describe('menu drawer contract', () => {
  const render = (open: boolean) => renderToStaticMarkup(<NavDrawer open={open} drawerRef={createRef()} pages={navigation} current="Task Board" onNavigate={noop} onClose={noop}/>)

  it('keeps aside#app-sidebar, hidden while closed', () => {
    expect(render(false)).toMatch(/<aside id="app-sidebar"[^>]*hidden=""/)
    expect(render(true)).not.toMatch(/<aside[^>]*hidden/)
  })

  it('has no footer: the signed-in user lives in the top bar, and "M" still toggles the menu', () => {
    const markup = render(true)
    expect(markup).not.toContain('ny-drawer-foot')
    expect(markup).not.toContain(user.name)
    expect(markup).not.toContain('Tekan')
  })

  it('lists the pages in order, marks the open one, and ends with "daily" in a new tab', () => {
    const markup = render(true)
    const labels = ['Kantor', 'Tugas Saya', 'Papan Tugas', 'Agent', 'Konten', 'Job Analyzer', 'Job Radar', 'Cek Laku', 'Panduan Brand', 'Pengaturan']
    const positions = labels.map((label) => markup.indexOf(`<span>${label}</span>`))
    expect(positions.every((position) => position > 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
    expect(markup).toMatch(/href="#\/task-board" class="ny-nav-link" aria-current="page"/)
    expect(markup).toContain(`<a class="ny-nav-link ny-nav-external" href="${DAILY_URL}" target="_blank" rel="noopener"><span>daily</span><svg`)
    expect(markup).toContain('<span class="ny-sr-only"> (tab baru)</span></a>')
    expect(markup.indexOf('<span>daily</span>')).toBeGreaterThan(positions[positions.length - 1]!)
    // lucide icons only: no Unicode glyphs left in the drawer.
    expect(markup).not.toMatch(/[⌂✓▦◎▶◈◆⚙✕↗]/u)
    expect(markup.match(/<svg/g)?.length).toBe(labels.length + 2) // one per page, close, daily
  })

  it('heads the drawer with the 28px NAYA icon, the word NAYA and DIGDAYA AI STUDIO, linking to Kantor', () => {
    const markup = render(true)
    expect(markup).toMatch(/<a class="ny-brand" href="#\/office"><span class="ny-logo" data-size="28"><img class="ny-logo-icon" src="[^"]*NAYA-icon[^"]*\.webp" alt="Naya" width="28" height="28" decoding="async"\/>/)
    expect(markup).toContain('<span class="ny-logo-word" aria-hidden="true">NAYA</span><span class="ny-logo-sub">DIGDAYA AI STUDIO</span>')
    expect(markup).not.toContain('ny-brand-mark')
  })
})

describe('top bar', () => {
  const render = (theme: 'light' | 'dark') => renderToStaticMarkup(<AppHeader page="Task Board" menuOpen={false} menuButtonRef={createRef()} onToggleMenu={noop} onHome={noop}
    sync={{ state: 'ok', label: 'Sinkron 10.32' }} theme={theme} onToggleTheme={noop} user={user} onSignOut={noop}/>)

  it('opens the drawer from a labelled button and names the page', () => {
    const markup = render('light')
    expect(markup).toContain('aria-controls="app-sidebar"')
    expect(markup).toContain('aria-label="Buka menu"')
    expect(markup).toContain('Papan Tugas')
  })

  it('shows the 24px NAYA icon and word as the link home, the same in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const markup = render(theme)
      expect(markup).toMatch(/<a class="ny-header-brand" href="#\/office" aria-label="Naya, ke Kantor"><span class="ny-logo" data-size="24"><img class="ny-logo-icon" src="[^"]*NAYA-icon[^"]*\.webp" alt="Naya" width="24" height="24" decoding="async"\/>/)
      expect(markup).toContain('<span class="ny-logo-word" aria-hidden="true">NAYA</span></span></span></a>')
    }
  })

  it('offers the opposite theme', () => {
    expect(render('light')).toContain('aria-label="Ganti ke mode gelap"')
    expect(render('dark')).toContain('aria-label="Ganti ke mode terang"')
  })

  it('keeps "Buka daily" and "Keluar" in the account menu, with icons instead of glyphs', () => {
    const markup = render('light')
    expect(markup).toContain(`href="${DAILY_URL}" target="_blank" rel="noopener"><span>Buka daily</span><svg`)
    expect(markup).toContain('<span>Keluar</span></button>')
    expect(markup).not.toMatch(/[☰☾☀↗]/u)
    expect(render('dark')).not.toMatch(/[☰☾☀↗]/u)
  })
})
