import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useMe } from '../../access.ts'
import { formatCompact, formatNumber } from '../../format.ts'
import { usePolling } from '../../polling.ts'
import { stationBadge } from '../../team.ts'
import type { OfficeStation, TeamTask, UsageSnapshot } from '../../types.ts'
import { formatCost } from '../../usage.ts'
import { AgentChat } from '../Chat.tsx'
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

export function OfficeDetail({ station, onClose }: { station: OfficeStation; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const [tab, setTab] = useState<DetailTab>('Overview')
  const me = useMe()
  const canChat = Boolean(me?.can.chat.includes(station.id))
  const tabs: DetailTab[] = ['Overview', ...(canChat ? ['Chat' as const] : [])]
  useEffect(() => { closeRef.current?.focus() }, [])
  const badge = stationBadge(station)
  const employee = station.employee
  const profile = employee ? undefined : station.id
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); return }
    if (event.key !== 'Tab') return
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    if (!focusable?.length) { event.preventDefault(); return }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    }
  }
  return <div className="office-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className={`office-detail${tab === 'Overview' && !employee ? '' : ' wide'}`} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="office-detail-title" onKeyDown={onKeyDown}>
      <button className="office-close" ref={closeRef} onClick={onClose} aria-label={`Tutup detail ${station.name}`}>Tutup</button>
      <div className="detail-head"><div className="detail-avatar"><PixelCharacter agent={station.id}/></div><div><p className="eyebrow">{employee ? 'ANGGOTA TIM' : 'DETAIL AGENT'}</p><h2 id="office-detail-title">{station.name}</h2><span className={`badge ${badge.tone}`}>{officeStateLabel(station)}</span>{station.privacy === 'locked' && <span className="badge muted">🔒 Terkunci</span>}</div></div>
      {profile && <div className="detail-tabs" role="tablist" aria-label={`Detail ${station.name}`}>{tabs.map((item) => <button type="button" role="tab" key={item} aria-selected={tab === item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{DETAIL_LABEL[item]}</button>)}</div>}
      <div role="tabpanel" aria-label={DETAIL_LABEL[tab]} className="detail-body">
        {employee && <>
          <p className="detail-activity">{employee.offShift ? 'Shift malam belum mulai, sedang tidur.' : PRESENCE_NOTE[employee.presence]}</p>
          {/* A colleague's plan only for those who see every task; the API leaves it out for the rest. */}
          {!me || me.can.see.allTasks || station.id === `employee:${me.user.employeeId}` ? <TeamKanban tasks={employee.tasks}/> : null}
          <dl className="office-detail-grid"><div><dt>Tim</dt><dd>{employee.team ?? '—'}</dd></div><div><dt>Sumber data</dt><dd>{station.provenance}</dd></div><div><dt>Kebaruan data</dt><dd>{station.freshness}</dd></div></dl>
        </>}
        {!employee && tab === 'Overview' && <>
          {station.activity && <p className="detail-activity">{station.activity}</p>}
          <dl className="office-detail-grid"><div><dt>Jenis agent</dt><dd>{station.role}</dd></div>{station.role !== 'OpenCode' && station.role !== 'Claude Code' && me?.can.see.usage && <AgentTokens agent={station.id}/>}<div><dt>Ruangan</dt><dd>{roomLabel(station.room)} / {station.roomPosition}</dd></div><div><dt>Tugas saat ini</dt><dd>{station.currentTask}</dd></div><div><dt>Aktivitas terakhir</dt><dd>{station.recentActivity}</dd></div><div><dt>Sumber data</dt><dd>{station.provenance}</dd></div><div><dt>Kebaruan data</dt><dd>{station.freshness}</dd></div></dl></>}
        {tab === 'Chat' && canChat && <AgentChat agent={station.id}/>}
      </div>
    </section>
  </div>
}
