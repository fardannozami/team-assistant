import { useEffect, useRef, useState } from 'react'
import { AppHeader, NavDrawer } from './design/shell.tsx'
import { syncStatus } from './design/shell-model.ts'
import { Agents } from './pages/Agents.tsx'
import { Office } from './pages/Office.tsx'
import { Settings } from './pages/Settings.tsx'
import { Content } from './pages/Content.tsx'
import { Ideas } from './pages/Ideas.tsx'
import { Jobs } from './pages/Jobs.tsx'
import { Radar } from './pages/Radar.tsx'
import { Brands } from './pages/Brands.tsx'
import { BoardPage } from './pages/board/BoardPage.tsx'
import { MyTasks } from './pages/MyTasks.tsx'
import { LOCKED_EVENT, loadMe, MeContext, type Me } from './access.ts'
import { consumeAuthRedirect, setToken } from './api.ts'
import { LoginScreen, SessionCheck } from './LockScreen.tsx'
import { usePolling } from './polling.ts'
import { canOpen, HOME, navigation, pageFromHash, pageLabel, pageSlug, type Page } from './routes.ts'
import { ThemeProvider, useTheme } from './theme-context.ts'
import type { DashboardSnapshot } from './types.ts'

/** Redesigned pages that lay out their own width and padding (no legacy main padding). */
const FLUSH: Page[] = ['Task Board', 'My Tasks', 'Agents', 'Content', 'Jobs', 'Radar', 'Ideas', 'Brands', 'Settings']

function currentPage(): Page {
  return typeof window === 'undefined' ? HOME : pageFromHash(window.location.hash)
}

function Shell({ me, onSignedOut }: { me: Me; onSignedOut: () => void }) {
  // Pages a role may not open (Agent, Konten, Job Analyzer) are left out of the menu, and an address
  // naming one opens the office instead.
  const allowed = (next: Page) => canOpen(next, me.can.see)
  const [requested, setPage] = useState<Page>(currentPage)
  const page = allowed(requested) ? requested : HOME
  const menu = navigation.filter(allowed)
  // Shared with Pengaturan's Terang/Gelap choice through ThemeProvider (one state, §3.2).
  const { theme, toggleTheme } = useTheme()
  // The navigation is a drawer over the page, closed by default, like a game's menu.
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const drawer = useRef<HTMLElement>(null)
  const main = useRef<HTMLElement>(null)
  const dashboard = usePolling<DashboardSnapshot>('/api/dashboard', 15_000)
  const data = dashboard.status === 'ready' ? dashboard.data : null

  useEffect(() => {
    const onHashChange = () => setPage(currentPage())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  useEffect(() => { document.title = `${pageLabel(page)} · Naya` }, [page])
  useEffect(() => {
    if (menuOpen) drawer.current?.querySelector<HTMLElement>('nav a[aria-current="page"], nav a')?.focus()
  }, [menuOpen])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menuOpen) { closeMenu(); return }
      if (event.key.toLowerCase() !== 'm' || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      if (document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      if (menuOpen) closeMenu(); else setMenuOpen(true)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  const closeMenu = () => {
    setMenuOpen(false)
    menuButton.current?.focus()
  }

  const navigate = (next: Page) => {
    if (!allowed(next)) return
    window.location.hash = `/${pageSlug(next)}`
    setPage(next)
    setMenuOpen(false)
    window.scrollTo?.({ top: 0 })
  }
  const signOut = () => {
    setToken(null)
    onSignedOut()
  }

  // Agent also gets the dashboard poll's freshness: stale data, the failure, and a refresh (G-22).
  const agents = <Agents runtime={data?.runtime ?? null} pending={dashboard.status === 'pending'} fetchedAt={data?.fetchedAt}
    stale={dashboard.status === 'ready' && Boolean(dashboard.stale)} failure={dashboard.status === 'failed' ? dashboard.message ?? '' : undefined}
    refreshing={dashboard.refreshing} onRefresh={dashboard.refresh}/>
  const content = page === 'Agents' ? agents : page === 'Office' ? <Office dashboard={data} dashboardPending={dashboard.status === 'pending'} onNavigate={navigate}/>: page === 'Task Board' ? <BoardPage/> : page === 'My Tasks' ? <MyTasks/> : page === 'Content' ? <Content/> : page === 'Jobs' ? <Jobs/> : page === 'Radar' ? <Radar/> : page === 'Ideas' ? <Ideas/> : page === 'Brands' ? <Brands/> : <Settings/>

  // The bar sits outside <main> (a banner landmark). Kantor's stage is sized against its fixed height.
  return <div className={`app ny-app${page === 'Office' ? ' app-office' : ''}`}>
    <a className="ny-skip-link" href="#konten" onClick={(event) => { event.preventDefault(); main.current?.focus() }}>Lewati ke konten</a>
    {menuOpen && <div className="ny-drawer-backdrop" onClick={closeMenu} aria-hidden="true"/>}
    <NavDrawer open={menuOpen} drawerRef={drawer} pages={menu} current={page} onNavigate={navigate} onClose={closeMenu}/>
    <AppHeader page={page} menuOpen={menuOpen} menuButtonRef={menuButton} onToggleMenu={() => (menuOpen ? closeMenu() : setMenuOpen(true))} onHome={() => navigate(HOME)}
      sync={syncStatus(dashboard)} theme={theme} onToggleTheme={toggleTheme} user={me.user} onSignOut={signOut}/>
    <main id="konten" ref={main} tabIndex={-1} className={`ny-main${FLUSH.includes(page) ? ' ny-main--flush' : ''}`}>
      {!me.hermes && <section className="ny-notice" role="alert"><strong>Hermes belum terhubung.</strong> API daily belum diberi HERMES_BRIDGE_URL dan BRIDGE_TOKEN, jadi kantor dan papan tugas kosong.</section>}
      {content}
    </main></div>
}

export function App() {
  // undefined while checking; null when signed out.
  const [me, setMe] = useState<Me | null | undefined>()
  const [authError, setAuthError] = useState<string>()
  useEffect(() => {
    let active = true
    // An unreachable API keeps the current state; the pages show it as unavailable.
    const check = () => void loadMe().then((next) => { if (active && next !== undefined) setMe(next); else if (active) setMe((current) => current ?? null) })
    // First take the token (or one-time link) daily put in the address after sign-in.
    void consumeAuthRedirect().then((error) => { if (active) { setAuthError(error); check() } })
    window.addEventListener(LOCKED_EVENT, check)
    return () => { active = false; window.removeEventListener(LOCKED_EVENT, check) }
  }, [])
  if (me === undefined) return <SessionCheck/>
  if (me === null) return <LoginScreen error={authError}/>
  return <MeContext.Provider value={me}><ThemeProvider><Shell me={me} onSignedOut={() => setMe(null)}/></ThemeProvider></MeContext.Provider>
}
