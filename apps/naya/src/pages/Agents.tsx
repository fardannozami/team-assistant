import { NAYA_ROSTER, type RosterAgent } from '@repo/shared/naya-roster'
import { ArrowRight, Info, Lock, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, CARD_ICON, CONTROL_ICON, PageToolbar, Skeleton } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { useHotkeys } from '../design/use-hotkeys.ts'
import { PHONE, useMediaQuery } from '../design/use-media-query.ts'
import { formatTime } from '../format.ts'
import { gatewayLabel, officeStateLabel } from '../office-state.ts'
import { usePolling } from '../polling.ts'
import type { OfficeSnapshot, OfficeStation, RuntimeSnapshot } from '../types.ts'
import { ActiveFilterChips } from './board/ActiveFilterChips.tsx'
import { FilterPopover } from './board/FilterPopover.tsx'
import { PixelCharacter } from './Office.tsx'
import {
  agentCards, agentChips, agentTitle, EMPTY_FILTERS, filterCards, filterCount, filterRoster, gatewayTone, KIND_LABEL, missingTools,
  ROSTER_STATUS_LABEL, rosterPillars, stationActivity, toggle, type AgentCard, type AgentFilters, type AgentKind, type RosterStatus,
} from './agents/agent-model.ts'

// Agent (Fase 5A, NAYA_REDESIGN_RULES.md §5.2): every Hermes profile on the machine is an agent, plus the
// coding tools (OpenCode, Claude Code) when installed; below it, Naya's roster (blueprint v3). Read-only.
// The runtime comes from the dashboard App already polls (with its freshness, G-22); the office adds
// where each agent is right now. PixelCharacter and the state labels are Kantor's, imported as they are.

const PAGE = 'Agent'

/** Placeholder cards while the runtime loads (hidden from screen readers; the live region says "Memuat"). */
function AgentSkeleton() {
  return <div className="ny-agent-grid" aria-hidden="true">
    {Array.from({ length: 6 }, (_, at) => <span key={at} className="ny-agent-card ny-agent-card--skeleton">
      <span className="ny-agent-avatar"/>
      <span className="ny-agent-main"><Skeleton width={`${70 - (at % 3) * 12}%`} height={14}/><Skeleton width="40%" height={10}/></span>
      <span className="ny-agent-props"><Skeleton width="90%" height={10}/><Skeleton width="60%" height={10}/><Skeleton width="75%" height={10}/></span>
    </span>)}
  </div>
}

function AgentCardView({ card, title, station, officeDown }: { card: AgentCard; title: string; station?: OfficeStation; officeDown: boolean }) {
  const titleId = `ny-agent-${card.id}`
  const activity = station && stationActivity(station)
  return <article className="ny-agent-card" aria-labelledby={titleId}>
    <span className="ny-agent-avatar" aria-hidden="true"><PixelCharacter agent={card.id}/></span>
    <div className="ny-agent-main">
      <h3 id={titleId} className="ny-agent-title">{title}</h3>
      <p className="ny-agent-source">{card.source}</p>
      {station?.privacy === 'locked' && <Badge className="ny-agent-lock" icon={<Lock {...CARD_ICON}/>}>Terkunci</Badge>}
    </div>
    <dl className="ny-agent-props">
      <div><dt>Model</dt><dd className="ny-agent-model">{card.model || 'Belum diatur'}</dd></div>
      <div><dt>Gerbang</dt><dd>{card.gateway ? <Badge tone={gatewayTone(card.gateway)}>{gatewayLabel(card.gateway)}</Badge> : <span className="ny-agent-dim">Tidak ada (alat CLI)</span>}</dd></div>
      <div><dt>Di kantor</dt><dd>{station
        ? <>{officeStateLabel(station.state)}{activity ? <span className="ny-agent-dim"> · {activity}</span> : null}</>
        : <span className="ny-agent-dim">{officeDown ? 'Belum terbaca' : 'Tidak terlihat di Kantor'}</span>}</dd></div>
    </dl>
  </article>
}

function StatusBadge({ agent }: { agent: RosterAgent }) {
  return agent.available ? <Badge tone="success">{ROSTER_STATUS_LABEL.active}</Badge> : <Badge>{ROSTER_STATUS_LABEL.inactive}</Badge>
}

/** Input then output, with the arrow as an icon and words for screen readers. */
function Contract({ agent }: { agent: RosterAgent }) {
  return <span className="ny-roster-contract">
    <span>{agent.input}</span>
    <ArrowRight {...CARD_ICON} className="ny-roster-arrow"/><span className="ny-sr-only"> menghasilkan </span>
    <span>{agent.output}</span>
  </span>
}

/** A table from 768px; stacked cards on phones (no sideways scroll). */
function Roster({ rows, phone }: { rows: RosterAgent[]; phone: boolean }) {
  if (phone) return <ul className="ny-roster-list">
    {rows.map((agent) => <li key={agent.code} className="ny-roster-item" data-available={agent.available || undefined}>
      <div className="ny-roster-item-head">
        <span className="ny-roster-code">{agent.label}</span>
        <strong className="ny-roster-name">{agent.name}</strong>
        <StatusBadge agent={agent}/>
      </div>
      <p className="ny-roster-pillar">{agent.pillar}</p>
      <dl className="ny-roster-facts">
        <div><dt>Masukan</dt><dd>{agent.input}</dd></div>
        <div><dt>Keluaran</dt><dd>{agent.output}</dd></div>
        <div><dt>PIC</dt><dd>{agent.pic}</dd></div>
      </dl>
      {agent.reason && <p className="ny-roster-reason">{agent.reason}</p>}
    </li>)}
  </ul>
  return <div className="ny-roster-wrap">
    <table className="ny-roster-table">
      <thead><tr><th scope="col">Kode</th><th scope="col">Agent</th><th scope="col">Masukan & Keluaran</th><th scope="col">PIC</th><th scope="col">Status</th></tr></thead>
      <tbody>{rows.map((agent) => <tr key={agent.code} data-available={agent.available || undefined}>
        <td><span className="ny-roster-code">{agent.label}</span></td>
        <td><strong className="ny-roster-name">{agent.name}</strong><span className="ny-roster-pillar">{agent.pillar}</span></td>
        <td><Contract agent={agent}/></td>
        <td>{agent.pic}</td>
        <td><StatusBadge agent={agent}/>{agent.reason && <span className="ny-roster-reason">{agent.reason}</span>}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

/**
 * Props from App: `runtime` and `pending` as before; `fetchedAt`, `stale`, `failure` (the dashboard
 * request's message when it failed), `refreshing` and `onRefresh` are the dashboard poll's freshness (G-22).
 */
export function Agents({ runtime, pending = false, fetchedAt, stale = false, failure, refreshing = false, onRefresh }: {
  runtime: RuntimeSnapshot | null
  pending?: boolean
  fetchedAt?: string
  stale?: boolean
  failure?: string
  refreshing?: boolean
  onRefresh?: () => void
}) {
  const office = usePolling<OfficeSnapshot>('/api/office', 15_000)
  const [filters, setFilters] = useState<AgentFilters>(EMPTY_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [manual, setManual] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const phone = useMediaQuery(PHONE)

  useHotkeys({ '/': () => searchRef.current?.focus(), f: () => setFilterOpen((open) => !open) })

  const busy = refreshing || office.refreshing
  const refreshNow = () => { setManual(true); onRefresh?.(); office.refresh() }
  // Say how a refresh the person asked for went, once it has.
  useEffect(() => {
    if (!manual || busy) return
    setManual(false)
    setAnnouncement(stale || failure ? 'Gagal memuat ulang daftar agent.' : `Daftar agent diperbarui ${formatTime(fetchedAt)}.`)
  }, [manual, busy, stale, failure, fetchedAt])

  const stations = new Map(office.status === 'ready' ? office.data.stations.map((station) => [station.id, station]) : [])
  const officeDown = office.status === 'failed'
  const officeStale = office.status === 'ready' && Boolean(office.stale)
  const title = (card: AgentCard) => agentTitle(card.id, stations.get(card.id))

  const cards = runtime ? agentCards(runtime) : []
  const shownCards = filterCards(cards, filters, title)
  const rosterRows = filterRoster(NAYA_ROSTER, filters)
  const activeCount = NAYA_ROSTER.filter((agent) => agent.available).length
  const missing = runtime ? missingTools(runtime) : []
  const profilesDown = runtime?.profiles.availability === 'unavailable'
  const count = filterCount(filters)
  const filtering = count > 0 || filters.query.trim() !== ''

  const apply = (next: AgentFilters) => {
    setFilters(next)
    setAnnouncement(`${filterCards(cards, next, title).length} agent dan ${filterRoster(NAYA_ROSTER, next).length} agent roster ditampilkan.`)
  }
  const reset = () => apply({ ...EMPTY_FILTERS })
  const retry = onRefresh ? <Button onClick={refreshNow} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button> : undefined

  let agentsBody
  if (pending) agentsBody = <AgentSkeleton/>
  else if (!runtime) {
    agentsBody = <StatePanel title="Daftar agent belum bisa dimuat" tone="danger" alert action={retry}>
      {failure || 'API daily tidak bisa dihubungi, jadi data runtime belum terbaca.'} Naya mencoba lagi otomatis.
    </StatePanel>
  } else if (cards.length === 0 && !profilesDown) {
    agentsBody = <StatePanel title="Belum ada agent">Server belum melaporkan profil Hermes atau alat CLI. Profil baru otomatis muncul di sini dan di Kantor.</StatePanel>
  } else if (shownCards.length === 0 && cards.length > 0) {
    agentsBody = <div className="ny-list-empty"><p>Tidak ada agent yang cocok dengan filter saat ini.</p><button type="button" className="ny-link-button" onClick={reset}>Reset filter</button></div>
  } else if (shownCards.length > 0) {
    agentsBody = <div className="ny-agent-grid">{shownCards.map((card) => <AgentCardView key={card.id} card={card} title={title(card)} station={stations.get(card.id)} officeDown={officeDown}/>)}</div>
  }

  return <div className="ny-page ny-page--agents">
    <p className="ny-sr-only" role="status" aria-live="polite">{pending ? 'Memuat daftar agent…' : announcement}</p>
    <PageToolbar heading={PAGE}
      search={{ id: 'ny-agents-search', value: filters.query, onChange: (query) => apply({ ...filters, query }), label: 'Cari agent atau roster', placeholder: 'Cari agent…', inputRef: searchRef, shortcut: true }}
      filter={<FilterPopover open={filterOpen} onOpenChange={setFilterOpen} label="Filter agent" count={count} onReset={reset} sections={[
        { id: 'kind', legend: 'Jenis agent', options: (['hermes', 'cli'] as AgentKind[]).map((value) => ({ value, label: KIND_LABEL[value] })), selected: filters.kinds, onToggle: (value) => apply({ ...filters, kinds: toggle(filters.kinds, value as AgentKind) }) },
        { id: 'status', legend: 'Status roster', options: (['active', 'inactive'] as RosterStatus[]).map((value) => ({ value, label: ROSTER_STATUS_LABEL[value] })), selected: filters.statuses, onToggle: (value) => apply({ ...filters, statuses: toggle(filters.statuses, value as RosterStatus) }) },
        { id: 'pillar', legend: 'Pilar roster', options: rosterPillars(NAYA_ROSTER).map((value) => ({ value, label: value })), selected: filters.pillars, onToggle: (value) => apply({ ...filters, pillars: toggle(filters.pillars, value) }) },
      ]}/>}
      sync={onRefresh ? { fetchedAt, stale, busy: manual && busy, onRefresh: refreshNow, scope: PAGE } : undefined}
      chips={<ActiveFilterChips chips={agentChips(filters)} onChange={apply} onReset={reset}/>}/>

    {stale && runtime && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang daftar agent. Menampilkan data terakhir{fetchedAt ? <> pukul <span className="ny-num">{formatTime(fetchedAt)}</span></> : null}.</span>
      {onRefresh && <button type="button" className="ny-link-button" onClick={refreshNow}>Coba lagi</button>}
    </div>}
    {!pending && runtime && cards.length > 0 && (officeDown || officeStale) && <div className="ny-banner" role="status">
      <Info {...CONTROL_ICON}/>
      <span>{officeDown ? 'Status kehadiran di Kantor sementara tidak tersedia. Kolom "Di kantor" terisi lagi setelah tersambung.' : 'Status kehadiran di Kantor mungkin belum terbaru.'}</span>
    </div>}

    <section className="ny-agents-section" aria-labelledby="ny-agents-title" aria-busy={pending || undefined}>
      <div className="ny-agents-head">
        <h2 id="ny-agents-title" className="ny-agents-title">Agent di server</h2>
        {!pending && runtime && cards.length > 0 && <span className="ny-agents-count ny-num">{filtering ? `${shownCards.length} dari ${cards.length}` : `${cards.length} agent`}</span>}
      </div>
      <p className="ny-agents-lead">Setiap profil Hermes di server adalah agent, ditambah alat CLI yang terpasang. Tidak ada yang diatur manual: profil baru otomatis muncul di sini dan di Kantor.</p>
      {!pending && profilesDown && <StatePanel title="Profil Hermes tidak terbaca" tone="warning" action={retry}>
        API daily tersambung, tetapi daftar profil Hermes di server tidak bisa dibaca saat ini.{runtime?.profiles.error?.message ? ` Detail: ${runtime.profiles.error.message}` : ''} Naya mencoba lagi otomatis.
      </StatePanel>}
      {agentsBody}
      {!pending && missing.length > 0 && <p className="ny-agents-note"><Info {...CARD_ICON}/><span>{missing.join(' dan ')} tidak terdeteksi di server, jadi belum tampil sebagai agent.</span></p>}
    </section>

    <section className="ny-agents-section" aria-labelledby="ny-roster-title">
      <div className="ny-agents-head">
        <h2 id="ny-roster-title" className="ny-agents-title">Roster Agent Naya</h2>
        <span className="ny-agents-count ny-num">{filtering ? `${rosterRows.length} dari ${NAYA_ROSTER.length}` : `${activeCount} aktif dari ${NAYA_ROSTER.length}`}</span>
      </div>
      <p className="ny-agents-lead">Saat memecah instruksi, Naya Core memilih agent untuk tiap bagian. Kontrak agent (masukan dan keluaran) menjadi instruksi kerjanya, dan hasilnya direview oleh peran di kolom PIC.</p>
      {rosterRows.length === 0
        ? <div className="ny-list-empty"><p>Tidak ada agent roster yang cocok dengan filter saat ini.</p><button type="button" className="ny-link-button" onClick={reset}>Reset filter</button></div>
        : <Roster rows={rosterRows} phone={phone}/>}
    </section>
  </div>
}
