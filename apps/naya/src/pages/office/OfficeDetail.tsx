import { Lock } from 'lucide-react'
import { useState } from 'react'
import { useMe } from '../../access.ts'
import { Badge, CARD_ICON, Dialog } from '../../components/ny-ui/index.ts'
import { formatCompact, formatNumber } from '../../format.ts'
import { usePolling } from '../../polling.ts'
import { stationBadge } from '../../team.ts'
import type { OfficeStation, TeamTask, UsageSnapshot } from '../../types.ts'
import { formatCost } from '../../usage.ts'
import { AgentChat } from '../Chat.tsx'
import { STATION_TONE } from './office-chrome.ts'
import { officeStateLabel, roomLabel } from './office-prefs.ts'
import { PixelCharacter } from './PixelCharacter.tsx'

const KANBAN: { status: TeamTask['status']; label: string }[] = [
  { status: 'doing', label: 'Dikerjakan' },
  { status: 'done', label: 'Selesai' },
  { status: 'blocked', label: 'Kendala' },
]

/** Today's work of a person on the team, from their standup (plan) and checkout (done, blockers). */
export function TeamKanban({ tasks }: { tasks: TeamTask[] }) {
  return <div className="team-kanban">{KANBAN.map((column) => {
    const cards = tasks.filter((task) => task.status === column.status)
    return <section key={column.status} className={`team-kanban-column ${column.status}`} aria-label={`${column.label} (${cards.length})`}>
      <h3>{column.label} <span className="room-count">{cards.length}</span></h3>
      {cards.length === 0 ? <p className="muted">—</p> : cards.map((task, index) => <article key={index} className="team-kanban-card">{task.title}</article>)}
    </section>
  })}</div>
}

const PRESENCE_NOTE = { absent: 'Belum mengirim standup hari ini.', working: 'Sedang mengerjakan rencana hari ini.', standby: 'Hari ini eksplorasi / standby, jadi santai di sekitar kantor.', resting: 'Sudah checkout, sedang istirahat.' } as const

/** This agent's tokens over the last 7 days and its rank in the crew (Hermes profiles only). */
function AgentTokens({ agent }: { agent: string }) {
  const usage = usePolling<UsageSnapshot>('/api/usage?days=7', 0)
  if (usage.status !== 'ready' || !Array.isArray(usage.data.agents)) return <div><dt>Token (7 hari)</dt><dd>{usage.status === 'pending' ? 'Memuat…' : 'Tidak tersedia'}</dd></div>
  const ranked = usage.data.agents.filter((item) => item.usage)
  const index = ranked.findIndex((item) => item.agent === agent)
  const mine = ranked[index]?.usage
  return <div><dt>Token (7 hari)</dt><dd>{mine ? `${formatNumber(mine.totalTokens)} · #${index + 1} dari ${ranked.length}${mine.costUsd !== undefined ? ` · perk. ${formatCost(mine.costUsd)}` : ''}${mine.topSession ? ` · sesi terbesar ${formatCompact(mine.topSession.tokens)}` : ''}` : 'Tidak tersedia'}</dd></div>
}

type DetailTab = 'Overview' | 'Chat'
const DETAIL_LABEL: Record<DetailTab, string> = { Overview: 'Ringkasan', Chat: 'Chat' }

/**
 * An agent's or a colleague's detail over the office (Kantor K-2): a right sheet (ny-ui Dialog, `variant="sheet"`),
 * rendered in place (`portal={false}`) so the static-render tests still read it. Radix traps Tab (close button
 * first, the tabs last: nothing focusable may follow them on Ringkasan), Escape, the X or a click outside closes
 * it. Office.tsx gives focus back to what opened it once the sheet is gone; `returnFocus` names the same element
 * for the Dialog's own hand-back. The scene behind is not touched, so the 3D camera stays where it was.
 */
export function OfficeDetail({ station, onClose, returnFocus }: { station: OfficeStation; onClose: () => void; returnFocus?: () => HTMLElement | null | undefined }) {
  const [tab, setTab] = useState<DetailTab>('Overview')
  const me = useMe()
  const canChat = Boolean(me?.can.chat.includes(station.id))
  const tabs: DetailTab[] = ['Overview', ...(canChat ? ['Chat' as const] : [])]
  const badge = stationBadge(station)
  const employee = station.employee
  const profile = employee ? undefined : station.id
  const note = employee ? (employee.offShift ? 'Shift malam belum mulai, sedang tidur.' : PRESENCE_NOTE[employee.presence]) : station.activity
  return <Dialog portal={false} variant="sheet" className={`ny-office-detail ny-office-detail--${employee ? 'member' : 'agent'}`}
    onOpenChange={(open) => { if (!open) onClose() }} returnFocus={returnFocus}
    eyebrow={employee ? 'ANGGOTA TIM' : 'DETAIL AGENT'} title={station.name}
    meta={<><Badge tone={STATION_TONE[badge.tone]}>{officeStateLabel(station)}</Badge>{station.privacy === 'locked' && <Badge icon={<Lock {...CARD_ICON}/>}>Terkunci</Badge>}</>}
    closeLabel={`Tutup detail ${station.name}`} closeClassName="office-close">
    <div className="ny-office-detail-head">
      <div className="ny-office-detail-avatar"><PixelCharacter agent={station.id}/></div>
      {note && <p className="ny-office-detail-note">{note}</p>}
    </div>
    {profile && <div className="detail-tabs" role="tablist" aria-label={`Detail ${station.name}`}>{tabs.map((item) => <button type="button" role="tab" key={item} aria-selected={tab === item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{DETAIL_LABEL[item]}</button>)}</div>}
    <div role="tabpanel" aria-label={DETAIL_LABEL[tab]} className="detail-body">
      {employee && <>
        {/* A colleague's plan only for those who see every task; the API leaves it out for the rest. */}
        {!me || me.can.see.allTasks || station.id === `employee:${me.user.employeeId}` ? <TeamKanban tasks={employee.tasks}/> : null}
        <dl className="office-detail-grid"><div><dt>Tim</dt><dd>{employee.team ?? '—'}</dd></div><div><dt>Sumber data</dt><dd>{station.provenance}</dd></div><div><dt>Kebaruan data</dt><dd>{station.freshness}</dd></div></dl>
      </>}
      {!employee && tab === 'Overview' && <dl className="office-detail-grid"><div><dt>Jenis agent</dt><dd>{station.role}</dd></div>{station.role !== 'OpenCode' && station.role !== 'Claude Code' && me?.can.see.usage && <AgentTokens agent={station.id}/>}<div><dt>Ruangan</dt><dd>{roomLabel(station.room)} / {station.roomPosition}</dd></div><div><dt>Tugas saat ini</dt><dd>{station.currentTask}</dd></div><div><dt>Aktivitas terakhir</dt><dd>{station.recentActivity}</dd></div><div><dt>Sumber data</dt><dd>{station.provenance}</dd></div><div><dt>Kebaruan data</dt><dd>{station.freshness}</dd></div></dl>}
      {tab === 'Chat' && canChat && <div className="ny-office-legacy"><AgentChat agent={station.id}/></div>}
    </div>
  </Dialog>
}
