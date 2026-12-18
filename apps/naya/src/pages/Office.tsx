import { Calendar, Coins, LayoutGrid, PanelRight, Sparkles, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Button, CONTROL_ICON } from '../components/ny-ui/index.ts'
import { usePolling } from '../polling.ts'
import { canOpen, pageLabel, type Page } from '../routes.ts'
import type { ActivitySnapshot, ChannelSnapshot, DashboardSnapshot, OfficeRoom, OfficeSnapshot, OfficeStation, TeamSnapshot } from '../types.ts'
import { teamStations } from '../team.ts'
import { LoadingState } from '../ui.tsx'
import { useMe } from '../access.ts'
import { hudItems } from './office/hud.ts'
import { displayHud, withDisplayActivity } from './office/office-chrome.ts'
import { OfficeDetail, TeamKanban } from './office/OfficeDetail.tsx'
import { OfficeOverlay } from './office/OfficeOverlay.tsx'
import { OfficePanel } from './office/OfficePanel.tsx'
import { OfficeRoom2d } from './office/OfficeRoom2d.tsx'
import { PixelCharacter } from './office/PixelCharacter.tsx'
import { SceneBoundary } from './office/SceneBoundary.tsx'
import { ROOMS, storedPanel, storedView, webglAvailable, type OfficeView, type OverlayKind, type PanelTab } from './office/office-prefs.ts'

export { OfficeDetail, PixelCharacter, TeamKanban }

// The 3D view (three.js) is only downloaded when someone switches to it.
const Office3D = lazy(() => import('./Office3D.tsx'))

/** The overlay buttons of the toolbar: label (hidden on phones, still the accessible name) and lucide icon. */
const OVERLAY_TOOL: Record<OverlayKind, { label: string; icon: LucideIcon }> = {
  chat: { label: 'Tanya Naya', icon: Sparkles }, tasks: { label: 'Tugas', icon: LayoutGrid }, calendar: { label: 'Kalender', icon: Calendar }, usage: { label: 'Token', icon: Coins },
}

/**
 * Keeps --ny-office-bar-h on the stage equal to the top bar's height (HUD + toolbar: one row on a wide screen,
 * more where they wrap), so the floor and room tabs, the 2D room and the side panel start right below it at any
 * width, with no fixed offsets (ny-office.css). Only CSS positions follow it: the 3D canvas keeps its size.
 */
function trackBar(bar: HTMLDivElement | null): (() => void) | undefined {
  const stage = bar?.parentElement
  if (!bar || !stage || typeof ResizeObserver === 'undefined') return undefined
  const observer = new ResizeObserver(() => stage.style.setProperty('--ny-office-bar-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`))
  observer.observe(bar)
  return () => observer.disconnect()
}

export function Office({ dashboard, dashboardPending = false, onNavigate }: { dashboard?: DashboardSnapshot | null; dashboardPending?: boolean; onNavigate?: (page: Page) => void } = {}) {
  const snapshot = usePolling<OfficeSnapshot>('/api/office', 10_000)
  const activitySnapshot = usePolling<ActivitySnapshot>('/api/activity', 15_000)
  const channelsSnapshot = usePolling<ChannelSnapshot>('/api/channels', 30_000)
  const teamSnapshot = usePolling<TeamSnapshot>('/api/team', 30_000)
  const team = teamSnapshot.status === 'ready' ? teamSnapshot.data : undefined
  const office = snapshot.status === 'ready' ? snapshot.data : undefined
  const activity = activitySnapshot.status === 'ready' ? activitySnapshot.data : undefined
  const channels = channelsSnapshot.status === 'ready' ? channelsSnapshot.data : undefined
  const [selectedId, setSelectedId] = useState<OfficeStation['id'] | undefined>()
  const selectedTrigger = useRef<HTMLElement | null>(null)
  const [chosenRoom, setChosenRoom] = useState<OfficeRoom | undefined>()
  const [view, setView] = useState<OfficeView>(() => typeof window === 'undefined' ? '2d' : storedView())
  const [webgl] = useState(() => typeof document === 'undefined' || webglAvailable())
  const [panel, setPanel] = useState<PanelTab | undefined>(() => typeof window === 'undefined' ? undefined : storedPanel())
  const [overlay, setOverlay] = useState<OverlayKind | undefined>()
  const me = useMe()
  // Kalender and Token only for those who may see them; the tasks overlay shows one's own cards.
  const overlays = (['chat', 'tasks', 'calendar', 'usage'] as const).filter((item) => item === 'calendar' ? me?.can.see.calendar : item === 'usage' ? me?.can.see.usage : true)
  const choosePanel = (next: PanelTab | undefined) => {
    setPanel(next)
    try { window.localStorage.setItem('mc.officePanel', next ?? 'closed') } catch { /* storage may be blocked */ }
  }
  const chooseView = (next: OfficeView) => {
    setView(next)
    try { window.localStorage.setItem('mc.officeView', next) } catch { /* storage may be blocked */ }
  }
  const show3d = view === '3d' && webgl
  const select = (station: OfficeStation, trigger: HTMLElement | null) => { selectedTrigger.current = trigger; setSelectedId(station.id) }
  // The agents, then the people who are in today (their avatars follow their standup).
  const agents = office?.stations ?? []
  // Activity lines in Indonesian for every view (2D, 3D, panel, detail); only that text changes (seats, rooms, states stay).
  const crew = [...agents, ...teamStations(team?.members ?? [], agents)].map(withDisplayActivity)
  const counts = Object.fromEntries(ROOMS.map((item) => [item, crew.filter((station) => station.room === item).length])) as Record<OfficeRoom, number>
  // Until the viewer picks a room, open wherever the crew currently is.
  const room: OfficeRoom = chosenRoom ?? (counts.Workspace === 0 && counts.Lounge > 0 ? 'Lounge' : 'Workspace')
  const stations = crew.filter((station) => station.room === room)
  const selected = crew.find((station) => station.id === selectedId)
  // Focus goes back to what opened the detail once the sheet is gone: while it is open, its focus trap
  // (Radix) would pull focus straight back in. No scrolling, so the 3D labels and camera stay put.
  const focusAfterDetail = useRef<HTMLElement | null>(null)
  const closeDetail = () => {
    focusAfterDetail.current = selectedTrigger.current
    setSelectedId(undefined)
  }
  useEffect(() => {
    if (selectedId !== undefined) return
    const target = focusAfterDetail.current
    focusAfterDetail.current = null
    if (target?.isConnected) target.focus({ preventScroll: true })
  }, [selectedId])
  if (snapshot.status === 'pending') return <LoadingState message="Membaca kondisi kantor…"/>
  const hud = displayHud(hudItems(office, dashboard, team), dashboard)
  // Hot desking: one unlabeled desk per agent and per person in today.
  const deskCount = crew.length
  return <section className={`office-stage view-${show3d ? '3d' : '2d'}`} aria-label="Kantor visual">
    <div className="ny-office-bar" ref={trackBar}>
      <div className="ny-office-hud" role="list" aria-label="Statistik utama">{hud.map((item) => { const body = <><span className="ny-office-chip-label">{item.label}</span><b>{item.value}</b></>; const className = `ny-office-chip${item.tone ? ` ny-office-chip--${item.tone}` : ''}`; return <div role="listitem" key={item.label}>{item.page && onNavigate && canOpen(item.page, me?.can.see) ? <button type="button" className={className} title={item.title ?? `Buka ${pageLabel(item.page)}`} onClick={() => onNavigate(item.page!)}>{body}</button> : <span className={className} title={item.title}>{body}</span>}</div> })}</div>
      <div className="ny-office-tools">
        <div className="ny-office-segment" role="group" aria-label="Tampilan kantor">{(['2d', '3d'] as const).map((item) => <button type="button" key={item} aria-pressed={view === item} onClick={() => chooseView(item)} disabled={item === '3d' && !webgl} title={item === '3d' && !webgl ? 'WebGL tidak tersedia di browser ini' : undefined}>{item.toUpperCase()}</button>)}</div>
        {overlays.map((item) => { const { label, icon: Icon } = OVERLAY_TOOL[item]; return <Button key={item} className="ny-office-tool" data-office-overlay={item} pressed={overlay === item} icon={<Icon {...CONTROL_ICON}/>} onClick={() => setOverlay(overlay === item ? undefined : item)}><span className="ny-office-tool-label">{label}</span></Button> })}
        <Button className="ny-office-tool" data-active={panel ? '' : undefined} aria-expanded={Boolean(panel)} aria-controls="office-panel" icon={<PanelRight {...CONTROL_ICON}/>} onClick={() => choosePanel(panel ? undefined : 'Crew')}><span className="ny-office-tool-label">Panel</span></Button>
      </div>
    </div>
    <div className="office-canvas">
      {show3d ? <SceneBoundary fallback={<section className="empty-state"><h2>Tampilan 3D tidak tersedia</h2><p>Kantor 3D tidak bisa dijalankan di perangkat ini. Beralih ke 2D.</p></section>}><Suspense fallback={<LoadingState message="Memuat kantor 3D…"/>}><Office3D stations={crew} onSelect={select}/></Suspense></SceneBoundary> : <>{view === '3d' && !webgl && <p className="muted office-note">3D butuh WebGL, yang tidak didukung browser ini. Menampilkan 2D.</p>}
        <OfficeRoom2d room={room} counts={counts} stations={stations} deskCount={deskCount} hasOffice={Boolean(office)} onChooseRoom={setChosenRoom} onSelect={select}/></>}
      {snapshot.status === 'failed' && <section className="empty-state office-failed"><h2>Tidak tersedia</h2><p>Data kantor tidak bisa dihubungi.</p></section>}
    </div>
    {show3d && <small className="office-3d-hint">Seret untuk memutar · seret klik kanan, dua jari, atau Geser untuk menggeser · scroll untuk zoom · klik agent untuk detail</small>}
    {panel && <OfficePanel panel={panel} onChoose={choosePanel} detailOpen={Boolean(selected)} office={office} request={snapshot} crew={crew} onSelect={select} dashboard={dashboard} dashboardPending={dashboardPending} onNavigate={onNavigate} activity={activity} channels={channels}/>}
    {overlay && <OfficeOverlay kind={overlay} onClose={() => setOverlay(undefined)} onNavigate={onNavigate}/>}
    {selected && <OfficeDetail station={selected} onClose={closeDetail} returnFocus={() => selectedTrigger.current}/>}
  </section>
}
