import { useRef, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { describeFailure } from '../../request-state.ts'
import { EmptyState } from '../../ui.tsx'
import { analytics, download, inPeriod, PROPOSAL_STATUSES, toCsv, type Job, type JobSummary, type Period, type ProposalStatus } from './job-model.ts'
import { JobCard } from './JobCard.tsx'

// Proposal & Analytics: how the proposals sent in a period went, which template gets more interviews
// (A/B), and every record, with export and import (including the standalone page's JSON).

const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'Semua waktu' },
  { value: 'this-month', label: 'Bulan ini' },
  { value: 'last-3', label: '3 bulan terakhir' },
  { value: 'last-6', label: '6 bulan terakhir' },
  { value: 'last-12', label: '12 bulan terakhir' },
  { value: 'month', label: 'Pilih bulan' },
]
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function Bars({ rows }: { rows: { label: string; value: number; display: string; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value))
  return <div className="job-bars">{rows.map((row) => <div key={row.label} className="job-bar-row">
    <span>{row.label}</span>
    <div className="job-bar"><span style={{ width: `${Math.round((row.value / max) * 100)}%` }}/></div>
    <b>{row.display}</b>
    {row.note && <small>{row.note}</small>}
  </div>)}</div>
}

export function JobDashboard({ jobs, onOpen, onChanged }: { jobs: JobSummary[]; onOpen: (id: string) => void; onChanged: () => void }) {
  const now = new Date()
  const [period, setPeriod] = useState<Period>('all')
  const [year, setYear] = useState(String(now.getFullYear()))
  const [month, setMonth] = useState(String(now.getMonth() + 1).padStart(2, '0'))
  const [status, setStatus] = useState<ProposalStatus | ''>('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const fileInput = useRef<HTMLInputElement>(null)

  const years = [...new Set([String(now.getFullYear()), ...jobs.map((job) => (job.sentDate ?? job.createdAt).slice(0, 4)).filter((value) => /^\d{4}$/.test(value))])].sort().reverse()
  const inRange = jobs.filter((job) => inPeriod(job, period, `${year}-${month}`, now))
  const sums = analytics(inRange)
  const listed = status ? inRange.filter((job) => job.proposalStatus === status) : inRange

  const exportAll = async (kind: 'json' | 'csv') => {
    setBusy(true)
    setMessage(undefined)
    try {
      const response = await apiFetch('/api/jobs/export')
      const data = await response.json().catch(() => undefined) as { proposals?: Job[]; error?: string } | undefined
      if (!response.ok || !data?.proposals) return setMessage({ ok: false, text: describeFailure(response.status, data?.error) })
      const stamp = new Date().toISOString().slice(0, 10)
      if (kind === 'json') download(`job-analyzer-${stamp}.json`, 'application/json', JSON.stringify(data, null, 2))
      else download(`job-analyzer-${stamp}.csv`, 'text/csv;charset=utf-8', '\uFEFF' + toCsv(data.proposals))
    } catch {
      setMessage({ ok: false, text: describeFailure(undefined) })
    } finally {
      setBusy(false)
    }
  }

  const importFile = async (file: File) => {
    setBusy(true)
    setMessage(undefined)
    try {
      const parsed = JSON.parse(await file.text()) as unknown
      const proposals = Array.isArray(parsed) ? parsed : (parsed as { proposals?: unknown })?.proposals
      if (!Array.isArray(proposals)) throw new Error('Bentuk JSON harus berupa array proposal atau object dengan properti proposals.')
      // The standalone page's records and this page's export both work; ids keep a second import from adding duplicates.
      const normalized = proposals.map((item: Record<string, unknown>) => ({ ...item, id: String(item.externalId ?? item.id ?? ''), format: item.format ?? item.proposalFormat, status: item.status && (PROPOSAL_STATUSES as readonly unknown[]).includes(item.status) ? item.status : item.proposalStatus, score: typeof item.score === 'number' ? { total: item.score } : item.score }))
      const result = await apiPost<{ saved: number }>('/api/jobs/import', { proposals: normalized })
      setMessage(result.ok ? { ok: true, text: `${result.data.saved} proposal diimpor atau diperbarui.` } : { ok: false, text: result.message })
      if (result.ok) onChanged()
    } catch (error) {
      setMessage({ ok: false, text: `Import gagal: ${(error as Error).message}` })
    } finally {
      setBusy(false)
    }
  }

  return <div className="job-dashboard">
    <section className="card job-toolbar" aria-label="Rentang waktu dan data">
      <label className="select-label">Rentang waktu <select value={period} onChange={(event) => setPeriod(event.target.value as Period)}>{PERIODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      {period === 'month' && <>
        <label className="select-label">Tahun <select value={year} onChange={(event) => setYear(event.target.value)}>{years.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="select-label">Bulan <select value={month} onChange={(event) => setMonth(event.target.value)}>{MONTHS.map((name, index) => <option key={name} value={String(index + 1).padStart(2, '0')}>{name}</option>)}</select></label>
      </>}
      <span className="job-toolbar-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void exportAll('json')}>Export JSON</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void exportAll('csv')}>Export CSV</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => fileInput.current?.click()}>Import JSON</button>
        <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file); event.target.value = '' }}/>
      </span>
      {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    </section>

    <div className="job-kpis">
      <article className="card"><span className="muted">Proposal terkirim</span><strong>{sums.sent}</strong></article>
      <article className="card"><span className="muted">Menuju interview</span><strong>{sums.interviewRate}%</strong></article>
      <article className="card"><span className="muted">Hired</span><strong>{sums.hired}</strong></article>
      <article className="card"><span className="muted">Conversion hired</span><strong>{sums.hireRate}%</strong></article>
      <article className="card"><span className="muted">Rata-rata skor job</span><strong>{sums.averageScore ?? '–'}</strong></article>
    </div>

    <div className="job-charts">
      <section className="card"><h3>Status proposal</h3><Bars rows={sums.byStatus.map((row) => ({ label: row.status, value: row.count, display: String(row.count) }))}/></section>
      <section className="card"><h3>A/B testing format proposal</h3>
        {sums.formats.length ? <Bars rows={sums.formats.map((row) => ({ label: row.format, value: row.interview, display: `${row.interview}% interview`, note: `${row.sent} terkirim · ${row.hired}% hired` }))}/>
          : <p className="muted">Tandai proposal sebagai Sent (atau lebih) dan pilih formatnya untuk mulai membandingkan.</p>}
      </section>
      <section className="card"><h3>Keputusan Claude</h3><Bars rows={sums.byDecision.map((row) => ({ label: row.decision, value: row.count, display: String(row.count) }))}/></section>
    </div>

    <section aria-labelledby="job-db-title">
      <div className="job-list-head">
        <h2 id="job-db-title">Database proposal <small>{listed.length}</small></h2>
        <label className="select-label">Status <select value={status} onChange={(event) => setStatus(event.target.value as ProposalStatus | '')}><option value="">Semua</option>{PROPOSAL_STATUSES.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {listed.length === 0 ? <EmptyState title="Belum ada proposal">Analisis lowongan di tab Analyzer, atau impor JSON dari halaman Job Analyzer lama.</EmptyState>
        : <div className="job-list">{listed.map((job) => <JobCard key={job.id} job={job} onOpen={onOpen}/>)}</div>}
    </section>
  </div>
}
