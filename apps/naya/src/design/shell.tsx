// The app shell's markup: top bar and menu drawer (NAYA_REDESIGN_RULES.md §3.4). Behaviour that the
// rest of the app relies on stays in App.tsx (which page is open, the M shortcut, focus on open/close).
// Contracts kept: the drawer is `aside#app-sidebar` toggled with `hidden`; "daily" (arrow icon) opens DAILY_URL in
// a new tab; the bar is exactly --ny-header-h tall (Kantor's stage height depends on it). The brand in the
// drawer and the bar is BrandMark (NAYA icon + word); the bar keeps only the icon on phones under 360px.

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'
import { ArrowUpRight, LogOut, Menu, Moon, Sun, X } from 'lucide-react'
import { DAILY_URL } from '../api.ts'
import { BrandMark } from '../components/ny-ui/brand.tsx'
import { CONTROL_ICON } from '../components/ny-ui/icon.ts'
import type { Theme } from '../preferences.ts'
import { HOME, pageLabel, pageSlug, type Page } from '../routes.ts'
import { initialsOf, NAV_ICON, type SyncStatus } from './shell-model.ts'

interface ShellUser { name: string; email: string; role: string | null }

const roleOf = (user: ShellUser) => user.role ?? 'Tanpa peran'

export function NavDrawer({ open, drawerRef, pages, current, onNavigate, onClose }: {
  open: boolean
  drawerRef: RefObject<HTMLElement | null>
  pages: readonly Page[]
  current: Page
  onNavigate: (page: Page) => void
  onClose: () => void
}) {
  return <aside id="app-sidebar" className="ny-drawer" ref={drawerRef} hidden={!open} aria-label="Menu">
    <div className="ny-drawer-head">
      <a className="ny-brand" href={`#/${pageSlug(HOME)}`} onClick={(event) => { event.preventDefault(); onNavigate(HOME) }}>
        <BrandMark size={28} sub="DIGDAYA AI STUDIO"/>
      </a>
      <button type="button" className="ny-icon-button" onClick={onClose} aria-label="Tutup menu" title="Tutup menu (Esc)"><X {...CONTROL_ICON}/></button>
    </div>
    <nav className="ny-nav" aria-label="Menu utama">
      {pages.map((item) => {
        const Icon = NAV_ICON[item]
        return <a key={item} href={`#/${pageSlug(item)}`} className="ny-nav-link" aria-current={current === item ? 'page' : undefined} onClick={(event) => { event.preventDefault(); onNavigate(item) }}>
          <span className="ny-nav-icon"><Icon {...CONTROL_ICON}/></span><span>{pageLabel(item)}</span>
        </a>
      })}
      <a className="ny-nav-link ny-nav-external" href={DAILY_URL} target="_blank" rel="noopener"><span>daily</span><ArrowUpRight {...CONTROL_ICON}/><span className="ny-sr-only"> (tab baru)</span></a>
    </nav>
  </aside>
}

export function AppHeader({ page, menuOpen, menuButtonRef, onToggleMenu, onHome, sync, theme, onToggleTheme, user, onSignOut }: {
  page: Page
  menuOpen: boolean
  menuButtonRef: RefObject<HTMLButtonElement | null>
  onToggleMenu: () => void
  onHome: () => void
  sync: SyncStatus
  theme: Theme
  onToggleTheme: () => void
  user: ShellUser
  onSignOut: () => void
}) {
  const themeLabel = `Ganti ke mode ${theme === 'dark' ? 'terang' : 'gelap'}`
  return <header className="ny-header">
    <div className="ny-header-start">
      <button type="button" ref={menuButtonRef} className="ny-icon-button" onClick={onToggleMenu} aria-controls="app-sidebar" aria-expanded={menuOpen} aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'} title="Menu (M)">{menuOpen ? <X {...CONTROL_ICON}/> : <Menu {...CONTROL_ICON}/>}</button>
      <span className="ny-header-trail">
        <a className="ny-header-brand" href={`#/${pageSlug(HOME)}`} onClick={(event) => { event.preventDefault(); onHome() }} aria-label="Naya, ke Kantor"><BrandMark size={24}/></a>
        <span className="ny-header-sep" aria-hidden="true">/</span>
        <span className="ny-header-page">{pageLabel(page)}</span>
      </span>
    </div>
    <div className="ny-header-end">
      <span className="ny-sync" data-state={sync.state} title={sync.label}>
        <span className="ny-sync-dot" aria-hidden="true"/><span className="ny-sync-text">{sync.label}</span>
      </span>
      <button type="button" className="ny-icon-button" data-ny-theme-toggle="" onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel}>{theme === 'dark' ? <Sun {...CONTROL_ICON}/> : <Moon {...CONTROL_ICON}/>}</button>
      <AccountMenu user={user} onSignOut={onSignOut}/>
    </div>
  </header>
}

/** Disclosure (not an ARIA menu): Esc or a click outside closes it and focus returns to the button. */
function AccountMenu({ user, onSignOut }: { user: ShellUser; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) button.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !open) return
    // Handled here so the drawer's and Kantor's own Escape listeners do not also react.
    event.stopPropagation()
    close(true)
  }
  // Tabbing past the last item closes it too (a click outside is handled by the listener above).
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    if (open && next && !event.currentTarget.contains(next)) close(false)
  }
  return <div className="ny-account" ref={box} onKeyDown={onKeyDown} onBlur={onBlur}>
    <button type="button" ref={button} className="ny-account-button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} title={user.email}>
      <span className="ny-avatar" aria-hidden="true">{initialsOf(user.name)}</span>
      <span className="ny-account-text"><span className="ny-account-name">{user.name}</span><span className="ny-account-role">{roleOf(user)}</span></span>
      <span className="ny-sr-only">, buka menu akun</span>
    </button>
    <div id={panelId} className="ny-account-panel" hidden={!open}>
      <div className="ny-account-who"><span className="ny-account-who-name">{user.name}</span><span className="ny-account-who-meta">{roleOf(user)} · {user.email}</span></div>
      <a className="ny-menu-item" href={DAILY_URL} target="_blank" rel="noopener" onClick={() => close(false)}><span>Buka daily</span><ArrowUpRight {...CONTROL_ICON}/><span className="ny-sr-only"> (tab baru)</span></a>
      <button type="button" className="ny-menu-item" onClick={onSignOut}><LogOut {...CONTROL_ICON}/><span>Keluar</span></button>
    </div>
  </div>
}
