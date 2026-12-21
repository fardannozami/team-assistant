import { Bot, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, CARD_ICON, CONTROL_ICON, IconButton, Select } from '../components/ny-ui/index.ts'
import { dayKey, monthEntries, type CalendarEntry } from '../cron-calendar.ts'
import { agentLabel } from '../format.ts'
import { usePolling } from '../polling.ts'
import { useAgentName, type AgentName } from '../agent-name.ts'
import type { CalendarSnapshot, ScheduledJob } from '../types.ts'
import { LoadingState, Unavailable } from '../ui.tsx'

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const KIND_LABEL: Record<CalendarEntry['kind'], string> = { run: 'Jadwal jalan', interval: 'Berulang sepanjang hari', overdue: 'Terlambat', 'last-ok': 'Terakhir jalan · OK', 'last-failed': 'Terakhir jalan · gagal' }
/** The agent filter's "every agent" value (a Radix Select value may not be ''). */
const ALL_AGENTS = '__all__'

function todayKey(): string {
  const now = new Date()
  return dayKey(now.getFullYear(), now.getMonth(), now.getDate())
}

/** A month grid of cron runs: upcoming runs from today, plus overdue and last-run markers. */
export function MonthView({ jobs: allJobs, agentName = agentLabel }: { jobs: ScheduledJob[]; agentName?: AgentName }) {
  const today = todayKey()
  const agents = [...new Set(allJobs.map((job) => job.agent).filter((agent): agent is string => Boolean(agent)))]
  const [agent, setAgent] = useState('')
  const jobs = agent ? allJobs.filter((job) => job.agent === agent) : allJobs
  const [cursor, setCursor] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() } })
  const [selected, setSelected] = useState(today)
  const entries = monthEntries(jobs, cursor.year, cursor.month, today)
  const first = new Date(cursor.year, cursor.month, 1)
  const lead = (first.getDay() + 6) % 7
  const days = new Date(cursor.year, cursor.month + 1, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)]
  const move = (delta: number) => setCursor(({ year, month }) => { const next = new Date(year, month + delta, 1); return { year: next.getFullYear(), month: next.getMonth() } })
  const selectedEntries = entries.get(selected) ?? []
  return <section className="month-view" aria-label="Kalender cron">
    <header className="month-head">
      <div className="month-nav" role="group" aria-label="Bulan">
        <IconButton variant="outline" label="Bulan sebelumnya" onClick={() => move(-1)}><ChevronLeft {...CONTROL_ICON}/></IconButton>
        <h2>{first.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</h2>
        <IconButton variant="outline" label="Bulan berikutnya" onClick={() => move(1)}><ChevronRight {...CONTROL_ICON}/></IconButton>
      </div>
      <Button onClick={() => { const now = new Date(); setCursor({ year: now.getFullYear(), month: now.getMonth() }); setSelected(today) }}>Hari ini</Button>
      {agents.length > 1 && <div className="month-filter"><span aria-hidden="true">Agent</span><Select label="Filter agent" className="month-filter-select" value={agent || ALL_AGENTS} onValueChange={(value) => setAgent(value === ALL_AGENTS ? '' : value)}
        options={[{ value: ALL_AGENTS, label: `Semua agent (${allJobs.length})` }, ...agents.map((item) => ({ value: item, label: `${agentName(item)} (${allJobs.filter((job) => job.agent === item).length})` }))]}/></div>}
      <span className="month-legend"><span><i className="kind-run"/>Jadwal</span><span><i className="kind-interval"/>Berulang</span><span><i className="kind-last-ok"/>Terakhir OK</span><span><i className="kind-last-failed"/>Gagal / Terlambat</span></span>
    </header>
    <div className="month-grid" role="grid">
      {WEEKDAYS.map((day) => <div key={day} className="month-weekday" role="columnheader">{day}</div>)}
      {cells.map((day, index) => {
        if (day === null) return <div key={`lead-${index}`} className="month-cell empty" aria-hidden="true"/>
        const key = dayKey(cursor.year, cursor.month, day)
        const list = entries.get(key) ?? []
        return <button type="button" role="gridcell" key={key} className={`month-cell${key === today ? ' today' : ''}${key === selected ? ' selected' : ''}${key < today ? ' past' : ''}`} onClick={() => setSelected(key)} aria-label={`${key}: ${list.length} jadwal`} aria-selected={key === selected}>
          <span className="month-day">{day}</span>
          {list.slice(0, 3).map((entry, entryIndex) => <span key={entryIndex} className={`month-entry kind-${entry.kind}`} title={`${entry.job}${entry.agent ? ` (${agentName(entry.agent)})` : ''} · ${KIND_LABEL[entry.kind]} ${entry.label}`}><b>{entry.label}</b> {entry.job}</span>)}
          {list.length > 3 && <span className="month-more">+{list.length - 3} lagi</span>}
          {list.length > 0 && <span className="month-dots" aria-hidden="true">{list.slice(0, 4).map((entry, entryIndex) => <i key={entryIndex} className={`kind-${entry.kind}`}/>)}</span>}
        </button>
      })}
    </div>
    <div className="month-day-detail">
      <p className="eyebrow">{new Date(`${selected}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      {selectedEntries.length === 0 ? <p className="muted">Tidak ada jadwal di hari ini.</p> : <ul>{selectedEntries.map((entry, index) => <li key={index}><Badge className={`month-kind kind-${entry.kind}`}>{KIND_LABEL[entry.kind]}</Badge> <strong className="month-job">{entry.job}</strong> <span className="month-time muted">{entry.label}</span>{entry.agent && <> <Badge className="month-agent" icon={<Bot {...CARD_ICON}/>}>{agentName(entry.agent)}</Badge></>}</li>)}</ul>}
      <small className="muted">Waktu mengikuti zona waktu server Hermes. Job yang dijeda hanya menampilkan jalan terakhirnya.</small>
    </div>
  </section>
}

function FailedProfiles({ profiles, agentName }: { profiles: string[]; agentName: AgentName }) {
  return <p className="file-notice" role="status">Cron job milik {profiles.map((profile) => agentName(profile)).join(', ')} tidak bisa dibaca, jadi tidak tampil di sini.</p>
}

/** The cron month view with its own data, for the Office overlay. */
export function CalendarOverlayView() {
  const snapshot = usePolling<CalendarSnapshot>('/api/calendar', 30_000)
  const agentName = useAgentName()
  const jobs = snapshot.status === 'ready' ? snapshot.data.jobs : undefined
  const failed = snapshot.status === 'ready' ? snapshot.data.failedProfiles : undefined
  if (snapshot.status === 'pending') return <LoadingState message="Membaca cron job…"/>
  return <>
    <Unavailable source={jobs} request={snapshot}/>
    {failed && <FailedProfiles profiles={failed} agentName={agentName}/>}
    {jobs?.availability === 'available' && <MonthView jobs={jobs.data} agentName={agentName}/>}
  </>
}
