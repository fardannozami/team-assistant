import { useState } from 'react'
import { usePolling } from '../polling.ts'
import { EmptyState, LoadingState, PageTitle } from '../ui.tsx'
import { JobCard } from './jobs/JobCard.tsx'
import { JobDashboard } from './jobs/JobDashboard.tsx'
import { JobDetail } from './jobs/JobDetail.tsx'
import { JobForm } from './jobs/JobForm.tsx'
import { JobSettingsCard } from './jobs/JobSettingsCard.tsx'
import type { JobSummary } from './jobs/job-model.ts'

// Job Analyzer (Owner, Admin and PM): a freelance job post goes into a queue; job-worker on the server
// has Claude Code score it, decide APPLY/CONSIDER/SKIP and draft a proposal. The proposals sent are
// tracked on the second tab.

const TABS = [
  { id: 'analyzer', label: 'Analyzer' },
  { id: 'dashboard', label: 'Proposal & Analytics' },
  { id: 'settings', label: 'Pengaturan' },
] as const
type Tab = typeof TABS[number]['id']

export function Jobs() {
  const [tab, setTab] = useState<Tab>('analyzer')
  const [open, setOpen] = useState<string>()
  // Faster while something is in the queue, so a result shows soon after Claude is done.
  const [busy, setBusy] = useState(false)
  const list = usePolling<{ jobs: JobSummary[]; fetchedAt: string }>('/api/jobs', busy ? 5_000 : 30_000)
  const jobs = list.status === 'ready' ? list.data.jobs : []
  const pending = jobs.some((job) => job.status === 'queued' || job.status === 'running')
  if (pending !== busy) setBusy(pending)

  return <>
    <PageTitle eyebrow="CLAUDE CODE × JOB ANALYZER" title="Job Analyzer">Masukkan lowongan freelance (link, teks halaman, screenshot, atau isi manual). Claude Code menilai kecocokannya dengan skor 100 poin, memutuskan APPLY, CONSIDER, atau SKIP, lalu menulis draf proposal. Lacak proposal yang terkirim di tab Proposal & Analytics.</PageTitle>
    <div className="segmented job-tabs" role="tablist" aria-label="Job Analyzer">
      {TABS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>)}
    </div>

    {tab === 'analyzer' && <>
      <JobForm onQueued={(id) => { list.refresh(); setOpen(id) }}/>
      <section className="job-recent" aria-labelledby="job-recent-title">
        <h2 id="job-recent-title">Analisis terbaru</h2>
        {list.status === 'pending' && <LoadingState message="Memuat analisis…"/>}
        {list.status === 'failed' && <p className="form-error" role="alert">{list.message}</p>}
        {list.status === 'ready' && (jobs.length === 0
          ? <EmptyState title="Belum ada analisis">Lowongan yang Anda analisis muncul di sini.</EmptyState>
          : <div className="job-list">{jobs.slice(0, 10).map((job) => <JobCard key={job.id} job={job} onOpen={setOpen}/>)}</div>)}
      </section>
    </>}
    {tab === 'dashboard' && (list.status === 'pending' ? <LoadingState message="Memuat proposal…"/>
      : list.status === 'failed' ? <p className="form-error" role="alert">{list.message}</p>
        : <JobDashboard jobs={jobs} onOpen={setOpen} onChanged={list.refresh}/>)}
    {tab === 'settings' && <JobSettingsCard/>}

    {open && <JobDetail id={open} onClose={() => setOpen(undefined)} onChanged={list.refresh}/>}
  </>
}
