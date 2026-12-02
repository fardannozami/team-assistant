import type { Polled } from '../../polling.ts'
import type { Page } from '../../routes.ts'
import { stationBadge } from '../../team.ts'
import type { ActivitySnapshot, ChannelSnapshot, DashboardSnapshot, OfficeSnapshot, OfficeStation } from '../../types.ts'
import { SourceStatus } from '../../ui.tsx'
import { Stats } from '../Stats.tsx'
import { officeStateLabel, PANEL_LABEL, PANEL_TABS, type PanelTab } from './office-prefs.ts'
import { PixelCharacter } from './PixelCharacter.tsx'

interface OfficePanelProps {
  panel: PanelTab
  onChoose: (next: PanelTab | undefined) => void
  detailOpen: boolean
  office?: OfficeSnapshot
  request: Polled<OfficeSnapshot>
  crew: OfficeStation[]
  onSelect: (station: OfficeStation, trigger: HTMLElement | null) => void
  dashboard?: DashboardSnapshot | null
  dashboardPending: boolean
  onNavigate?: (page: Page) => void
  activity?: ActivitySnapshot
  channels?: ChannelSnapshot
}

/** The side panel over the office: the crew list, the dashboard stats, or live sessions and channels. */
export function OfficePanel({ panel, onChoose, detailOpen, office, request, crew, onSelect, dashboard, dashboardPending, onNavigate, activity, channels }: OfficePanelProps) {
  const sessions = activity?.sessions
  const channelSource = channels?.channels
  const stationButton = (station: OfficeStation) => { const badge = stationBadge(station); return <button type="button" className="crew-row" key={station.id} onClick={(event) => onSelect(station, event.currentTarget)} aria-label={`Detail ${station.name}: ${officeStateLabel(station)}`}><PixelCharacter agent={station.id}/><span><strong>{station.name}</strong><small>{station.activity || station.role}</small></span><span className={`badge ${badge.tone}`}>{badge.label}</span></button> }
  return <aside id="office-panel" className="office-panel" aria-label="Panel kantor" onKeyDown={(event) => { if (event.key === 'Escape' && !detailOpen) { event.stopPropagation(); onChoose(undefined) } }}>
    <div className="office-panel-head"><div className="panel-tabs" role="tablist" aria-label="Panel">{PANEL_TABS.map((tab) => <button type="button" role="tab" key={tab} aria-selected={panel === tab} className={panel === tab ? 'active' : ''} onClick={() => onChoose(tab)}>{PANEL_LABEL[tab]}</button>)}</div><button type="button" className="icon-button" onClick={() => onChoose(undefined)} aria-label="Tutup panel">✕</button></div>
    <div className="office-panel-body" role="tabpanel" aria-label={PANEL_LABEL[panel]}>
      {panel === 'Crew' && <>
        <SourceStatus source={office ? { availability: 'available', data: null } : undefined} fetchedAt={office?.fetchedAt} request={request}/>
        <section className="office-summary"><p className="eyebrow">RINGKASAN KRU</p><strong>{office?.summary.active ?? 0} sedang bekerja</strong><span>{office?.summary.idle ?? 0} santai</span><span>{office?.summary.unknown ?? 0} tidak diketahui / {office?.summary.offline ?? 0} offline</span><hr/><span>Gateway berjalan: {office ? `${office.summary.gatewaysReachable} dari ${office.summary.gatewaysDeclared}` : 'Tidak tersedia'}</span></section>
        <div className="crew-list">{crew.map(stationButton)}</div>
        <small className="muted">Hanya pekerjaan yang jelas sumbernya yang ditampilkan. Pilih agent untuk melihat sumber dan kebaruan datanya.</small>
      </>}
      {panel === 'Stats' && <Stats dashboard={dashboard ?? null} pending={dashboardPending} onNavigate={onNavigate}/>}
      {panel === 'Activity' && <>
        <section className="office-feed"><p className="eyebrow">AKTIVITAS LANGSUNG</p><h2>Sesi terbaru</h2>{sessions?.availability === 'unavailable' ? <p>Tidak tersedia</p> : !sessions ? <p>Memuat sesi…</p> : sessions.data.length === 0 ? <p>Belum ada data sesi.</p> : sessions.data.slice(0, 5).map((session) => <article key={session.id ?? session.title}><strong>{session.title}</strong><span>{session.lastActive}</span></article>)}<small>Sesi yang tidak terkait agent tidak mengubah status kru.</small></section>
        <section className="office-feed"><p className="eyebrow">KANAL</p><h2>Platform pesan</h2>{channelSource?.availability === 'unavailable' ? <p>Tidak tersedia</p> : !channelSource ? <p>Memuat status…</p> : channelSource.data.length === 0 ? <p>Belum ada kanal yang diatur.</p> : channelSource.data.map((channel) => <article key={channel.name}><strong>{channel.name}</strong><span>{channel.status}</span></article>)}{channels?.activeSessions !== undefined && <small>{channels.activeSessions} sesi aktif</small>}</section>
      </>}
    </div>
  </aside>
}
