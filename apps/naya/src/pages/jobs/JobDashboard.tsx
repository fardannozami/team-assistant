import { Download, FileSearch, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { Button, CONTROL_ICON, Select } from '../../components/ny-ui/index.ts'
import { StatePanel } from '../../design/ny-ui.tsx'
import { describeFailure } from '../../request-state.ts'
import { DECISION_META, formatLabel, MONTHS, PERIOD_OPTIONS, PROPOSAL_STATUS_LABEL } from './job-labels.ts'
import { batches, importSummary, prepareImport, workspaceJobs, type WorkspaceJobs } from './job-input.ts'
import { analytics, download, toCsv, type Job, type JobSummary, type Period } from './job-model.ts'
import { periodLabel, type JobPeriod } from './job-page-model.ts'
import { JobCard } from './JobCard.tsx'

// Proposal & Analitik (Fase 5C, §5.4): how the proposals in the period went (5 KPI tiles), which status they are
// in, which format gets more interviews (A/B) and what Claude decided (3 bar lists), then every record that
// matches. Export and import keep the old formats byte for byte: the CSV header and values and the JSON are the
// API's (`toCsv`, the /export response), and the import accepts the same files as before.

export type DataMessage = { ok: boolean; text: string }

/** "Rentang waktu" (6 periods) and, for "Pilih bulan", the year and month: Radix Selects in the toolbar. */
export function PeriodPicker({ range, years, onChange }: { range: JobPeriod; years: string[]; onChange: (next: JobPeriod) => void }) {
  return <div className="ny-job-period" role="group" aria-label="Rentang waktu">
    <Select className="ny-job-period-select" label="Rentang waktu" value={range.period} onValueChange={(period) => onChange({ ...range, period: period as Period })} options={PERIOD_OPTIONS}/>
    {range.period === 'month' && <>
      <Select className="ny-job-year-select" label="Tahun" value={range.year} onValueChange={(year) => onChange({ ...range, year })} options={years.map((year) => ({ value: year, label: year }))}/>
      <Select className="ny-job-month-select" label="Bulan" value={range.month} onValueChange={(month) => onChange({ ...range, month })}
        options={MONTHS.map((name, index) => ({ value: String(index + 1).padStart(2, '0'), label: name }))}/>
    </>}
  </div>
}

/**
 * "Ekspor JSON", "Ekspor CSV", "Impor JSON" (lucide Download/Upload). The files and the request are the ones
 * from before the redesign; on a phone the buttons read "JSON", "CSV", "Impor" (full names stay for screen readers).
 */
export function DataActions({ onMessage, onImported }: { onMessage: (message: DataMessage | undefined) => void; onImported: () => void }) {
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const exportAll = async (kind: 'json' | 'csv') => {
    setBusy(true)
    onMessage(undefined)
    try {
      const response = await apiFetch('/api/jobs/export')
      const data = await response.json().catch(() => undefined) as { proposals?: Job[]; error?: string } | undefined
      if (!response.ok || !data?.proposals) return onMessage({ ok: false, text: describeFailure(response.status, data?.error) })
      const stamp = new Date().toISOString().slice(0, 10)
      if (kind === 'json') download(`job-analyzer-${stamp}.json`, 'application/json', JSON.stringify(data, null, 2))
      else download(`job-analyzer-${stamp}.csv`, 'text/csv;charset=utf-8', '﻿' + toCsv(data.proposals))
      onMessage({ ok: true, text: `${data.proposals.length} proposal diekspor ke ${kind.toUpperCase()}.` })
    } catch {
      onMessage({ ok: false, text: describeFailure(undefined) })
    } finally {
      setBusy(false)
    }
  }

  /**
   * What is already in this workspace (GET /api/jobs/export): records exported from here are not added twice, and
   * a record whose id is already here with a fuller analysis is not written over (any file can hold one).
   */
  const existingJobs = async (): Promise<WorkspaceJobs> => {
    const response = await apiFetch('/api/jobs/export')
    const data = await response.json().catch(() => undefined) as { proposals?: unknown[]; error?: string } | undefined
    if (!response.ok || !Array.isArray(data?.proposals)) throw new Error(`data yang sudah ada belum bisa dicek. ${describeFailure(response.status, data?.error)}`)
    return workspaceJobs(data.proposals)
  }

  const importFile = async (file: File) => {
    setBusy(true)
    onMessage(undefined)
    let saved = 0
    try {
      const parsed = JSON.parse(await file.text()) as unknown
      const proposals = Array.isArray(parsed) ? parsed : (parsed as { proposals?: unknown })?.proposals
      if (!Array.isArray(proposals)) throw new Error('Bentuk JSON harus berupa array proposal atau objek dengan properti proposals.')
      // The standalone page's records and this page's export both work: nulls out, texts cut to the API's limits,
      // a stable id for a record without one (a second import updates it instead of adding it again), and the
      // analysis of this page's export where the import reads it.
      const prepared = prepareImport(proposals, await existingJobs())
      if (prepared.proposals.length === 0) {
        const left = [
          prepared.existing ? `${prepared.existing} proposal di file ini sudah ada di Naya.` : '',
          prepared.kept ? `${prepared.kept} proposal dibiarkan agar analisis yang lebih lengkap di Naya tidak tertimpa.` : '',
        ].filter(Boolean)
        if (left.length) return onMessage({ ok: true, text: `Tidak ada yang diimpor: ${left.join(' ')}${prepared.invalid ? ` ${prepared.invalid} data lain bukan proposal yang valid.` : ''}` })
        throw new Error(prepared.invalid ? `${prepared.invalid} data di file bukan proposal yang valid.` : 'File tidak berisi proposal.')
      }
      // At most 1000 per request (the API's limit): one batch after another, the counts added up.
      const runs = batches(prepared.proposals)
      for (const [index, run] of runs.entries()) {
        const result = await apiPost<{ saved: number }>('/api/jobs/import', { proposals: run })
        if (!result.ok) {
          const where = runs.length > 1 ? ` di batch ${index + 1} dari ${runs.length}` : ''
          return onMessage({ ok: false, text: `Impor berhenti${where}: ${result.message}${saved ? ` ${saved} proposal sudah tersimpan.` : ''}` })
        }
        saved += Number(result.data.saved) || 0
      }
      onMessage({ ok: true, text: importSummary(saved, prepared) })
    } catch (error) {
      onMessage({ ok: false, text: `Impor gagal: ${(error as Error).message}` })
    } finally {
      setBusy(false)
      if (saved) onImported()
    }
  }

  return <div className="ny-job-data-actions" role="group" aria-label="Ekspor dan impor data">
    <Button icon={<Download {...CONTROL_ICON}/>} disabled={busy} onClick={() => void exportAll('json')}><span><span className="ny-job-act-long">Ekspor </span>JSON</span></Button>
    <Button icon={<Download {...CONTROL_ICON}/>} disabled={busy} onClick={() => void exportAll('csv')}><span><span className="ny-job-act-long">Ekspor </span>CSV</span></Button>
    <Button icon={<Upload {...CONTROL_ICON}/>} disabled={busy} onClick={() => fileInput.current?.click()}><span>Impor<span className="ny-job-act-long"> JSON</span></span></Button>
    <input ref={fileInput} type="file" accept="application/json,.json" hidden aria-label="Berkas JSON untuk diimpor"
      onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file); event.target.value = '' }}/>
  </div>
}

/** One single-series bar list: the value is printed beside every bar (text tokens), the bar is one hue on a quiet track. */
function Bars({ id, title, rows, empty }: { id: string; title: string; rows: { key: string; label: string; value: number; display: string; note?: string }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((row) => row.value))
  return <section className="ny-job-chart" aria-labelledby={id}>
    <h3 id={id} className="ny-job-chart-title">{title}</h3>
    {rows.length === 0 && empty ? <p className="ny-hint">{empty}</p> : <ul className="ny-bars">
      {rows.map((row) => <li key={row.key} className="ny-bar-row">
        <span className="ny-bar-label" title={row.label}>{row.label}</span>
        <span className="ny-bar-value ny-num">{row.display}</span>
        <span className="ny-bar-track" aria-hidden="true"><span className="ny-bar-fill" style={{ width: `${Math.round((row.value / max) * 100)}%` }}/></span>
        {row.note && <span className="ny-bar-note">{row.note}</span>}
      </li>)}
    </ul>}
  </section>
}

export function JobDashboard({ jobs, shown, filtering, range, onOpen, onResetFilters, onAllTime, onAnalyze }: {
  /** Every record, to tell "nothing yet" from "nothing matches". */
  jobs: JobSummary[]
  /** The records after the filters and the period: the tiles, the charts and the list all read these. */
  shown: JobSummary[]
  filtering: boolean
  range: JobPeriod
  onOpen: (id: string) => void
  onResetFilters: () => void
  onAllTime: () => void
  onAnalyze: () => void
}) {
  if (jobs.length === 0) {
    return <StatePanel title="Belum ada proposal" action={<Button icon={<FileSearch {...CONTROL_ICON}/>} onClick={onAnalyze}>Analisis lowongan</Button>}>
      Analisis lowongan di tab Analisis, atau impor JSON dari halaman Job Analyzer lama lewat tombol Impor JSON.
    </StatePanel>
  }
  const sums = analytics(shown)
  const kpis = [
    { label: 'Proposal terkirim', value: String(sums.sent) },
    { label: 'Menuju wawancara', value: `${sums.interviewRate}%` },
    { label: 'Diterima', value: String(sums.hired) },
    { label: 'Konversi diterima', value: `${sums.hireRate}%` },
    { label: 'Rata-rata skor', value: sums.averageScore === null ? '–' : String(sums.averageScore), hint: sums.averageScore === null ? 'Belum ada skor' : 'dari 100' },
  ]

  let list
  if (shown.length > 0) list = <div className="ny-job-list">{shown.map((job) => <JobCard key={job.id} job={job} onOpen={onOpen}/>)}</div>
  else if (filtering) list = <div className="ny-list-empty"><p>Tidak ada lowongan yang cocok dengan filter saat ini.</p><button type="button" className="ny-link-button" onClick={onResetFilters}>Reset filter</button></div>
  else list = <div className="ny-list-empty"><p>Tidak ada lowongan pada rentang waktu {periodLabel(range.period).toLowerCase()}.</p><button type="button" className="ny-link-button" onClick={onAllTime}>Tampilkan semua waktu</button></div>

  return <div className="ny-job-dashboard">
    <dl className="ny-job-kpis" aria-label="Ringkasan proposal">
      {kpis.map((kpi) => <div key={kpi.label} className="ny-job-kpi">
        <dt>{kpi.label}</dt>
        <dd className="ny-num">{kpi.value}{kpi.hint && <span className="ny-job-kpi-hint">{kpi.hint}</span>}</dd>
      </div>)}
    </dl>

    <div className="ny-job-charts">
      <Bars id="ny-job-chart-status" title="Status proposal" rows={sums.byStatus.map((row) => ({ key: row.status, label: PROPOSAL_STATUS_LABEL[row.status], value: row.count, display: String(row.count) }))}/>
      <Bars id="ny-job-chart-format" title="Uji A/B format proposal" empty="Tandai proposal sebagai Terkirim (atau lebih lanjut) dan pilih formatnya untuk mulai membandingkan."
        rows={sums.formats.map((row) => ({ key: row.format, label: formatLabel(row.format), value: row.interview, display: `${row.interview}% wawancara`, note: `${row.sent} terkirim · ${row.hired}% diterima` }))}/>
      <Bars id="ny-job-chart-decision" title="Keputusan Claude" rows={sums.byDecision.map((row) => ({ key: row.decision, label: DECISION_META[row.decision].label, value: row.count, display: String(row.count) }))}/>
    </div>

    <section className="ny-job-records" aria-labelledby="ny-job-records-title">
      <div className="ny-content-list-head">
        <h2 id="ny-job-records-title" className="ny-content-panel-title">Daftar proposal</h2>
        <span className="ny-content-count ny-num">{shown.length === jobs.length ? `${jobs.length} lowongan` : `${shown.length} dari ${jobs.length}`}</span>
      </div>
      {list}
    </section>
  </div>
}
