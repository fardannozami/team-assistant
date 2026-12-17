import { ArrowRight, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, CONTROL_ICON, PageToolbar, Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { useHotkeys } from '../design/use-hotkeys.ts'
import { formatTime } from '../format.ts'
import { usePolling } from '../polling.ts'
import { ActiveFilterChips } from './board/ActiveFilterChips.tsx'
import { FilterPopover } from './board/FilterPopover.tsx'
import { JobCard, JobCardSkeleton } from './jobs/JobCard.tsx'
import { DataActions, JobDashboard, PeriodPicker, type DataMessage } from './jobs/JobDashboard.tsx'
import { JobDetail } from './jobs/JobDetail.tsx'
import { JobForm } from './jobs/JobForm.tsx'
import { DECISION_META, DECISION_ORDER, PROPOSAL_STATUS_LABEL } from './jobs/job-labels.ts'
import { PROPOSAL_STATUSES, type Decision, type JobSummary, type ProposalStatus } from './jobs/job-model.ts'
import { EMPTY_FILTERS, filterCount, filterJobs, isFiltering, jobChips, periodNow, platformsOf, recentJobs, TABS, toggle, yearsOf, type JobFilters, type JobPeriod, type JobTab } from './jobs/job-page-model.ts'
import { JobSettingsCard } from './jobs/JobSettingsCard.tsx'

// Job Analyzer (Owner, Admin and PM; guard see.jobs in App.tsx; Fase 5C, NAYA_REDESIGN_RULES.md §5.4 + R-F5): a
// freelance job post goes into a queue; job-worker on the server has Claude Code score it, decide APPLY/CONSIDER/
// SKIP (Lamar / Pertimbangkan / Lewati on screen) and draft a proposal. Three Radix tabs: Analisis (form + the
// newest ten), Proposal & Analitik (toolbar, KPIs, charts, every record, export/import) and Pengaturan.
// The page name is the top bar breadcrumb plus a hidden h1; no legacy hero.

const PAGE = 'Job Analyzer'

export function Jobs() {
  const [tab, setTab] = useState<JobTab>('analyzer')
  const [open, setOpen] = useState<string>()
  // Faster while something is in the queue, so a result shows soon after Claude is done.
  const [busy, setBusy] = useState(false)
  const list = usePolling<{ jobs: JobSummary[]; fetchedAt: string }>('/api/jobs', busy ? 5_000 : 30_000)
  const jobs = list.status === 'ready' ? list.data.jobs : []
  const pending = jobs.some((job) => job.status === 'queued' || job.status === 'running')
  if (pending !== busy) setBusy(pending)

  const [filters, setFilters] = useState<JobFilters>(EMPTY_FILTERS)
  const [range, setRange] = useState<JobPeriod>(() => periodNow())
  const [filterOpen, setFilterOpen] = useState(false)
  const [manual, setManual] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [dataMessage, setDataMessage] = useState<DataMessage>()
  // Set by "/" from another tab: the field is focused once its panel is shown (after this render).
  const focusSearch = useRef(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const dashboardTab = useRef<HTMLButtonElement>(null)

  // "/" and "F" belong to the Proposal & Analitik toolbar: from another tab they switch to it first.
  useHotkeys({
    '/': () => { if (tab === 'dashboard') searchRef.current?.focus(); else { focusSearch.current = true; setTab('dashboard') } },
    f: () => { setTab('dashboard'); setFilterOpen((value) => (tab === 'dashboard' ? !value : true)) },
  })
  useEffect(() => {
    if (!focusSearch.current || !searchRef.current) return
    focusSearch.current = false
    searchRef.current.focus()
  })

  const stale = list.status === 'ready' && Boolean(list.stale)
  const fetchedAt = list.status === 'ready' ? list.data.fetchedAt : undefined
  const shown = filterJobs(jobs, filters, range)
  const refreshNow = () => { setManual(true); list.refresh() }
  // Say how a refresh the person asked for went, once it has.
  useEffect(() => {
    if (!manual || list.refreshing) return
    setManual(false)
    setAnnouncement(list.status !== 'ready' || list.stale ? 'Gagal memuat ulang daftar analisis.' : `Daftar analisis diperbarui ${formatTime(list.data.fetchedAt)}.`)
  }, [manual, list])

  const apply = (next: JobFilters, nextRange = range) => {
    setFilters(next)
    setRange(nextRange)
    setAnnouncement(`${filterJobs(jobs, next, nextRange).length} lowongan ditampilkan.`)
  }
  const resetFilters = () => apply({ ...EMPTY_FILTERS })
  // "Lihat semua (n)": every record, on the second tab, with focus on its tab so the switch is heard.
  const showAll = () => {
    apply({ ...EMPTY_FILTERS }, { ...range, period: 'all' })
    setTab('dashboard')
    requestAnimationFrame(() => dashboardTab.current?.focus())
  }
  const close = useCallback(() => setOpen(undefined), [])
  // Back to the card that opened the sheet, in the visible tab (the card may have been re-rendered by a poll).
  const returnFocus = useCallback(() => (open ? document.querySelector<HTMLElement>(`.ny-job-panel:not([hidden]) [data-job-id="${CSS.escape(open)}"]`) : null), [open])

  const retry = <Button onClick={refreshNow} disabled={manual && list.refreshing} icon={<RefreshCw {...CONTROL_ICON} className={manual && list.refreshing ? 'ny-spin' : undefined}/>}>Coba lagi</Button>
  const failed = list.status === 'failed' && <StatePanel title="Daftar analisis belum bisa dimuat" tone="danger" alert action={retry}>{list.message || 'API daily tidak bisa dihubungi.'} Naya mencoba lagi otomatis.</StatePanel>

  let recent
  if (list.status === 'pending') recent = <JobCardSkeleton/>
  else if (failed) recent = failed
  else if (jobs.length === 0) recent = <div className="ny-list-empty"><p>Belum ada analisis. Lowongan yang Anda analisis muncul di sini.</p></div>
  else recent = <div className="ny-job-list">{recentJobs(jobs).map((job) => <JobCard key={job.id} job={job} onOpen={setOpen}/>)}</div>

  const platforms = platformsOf(jobs)
  const sections = [
    { id: 'decision', legend: 'Keputusan', options: DECISION_ORDER.map((value) => ({ value, label: DECISION_META[value].label })), selected: filters.decisions, onToggle: (value: string) => apply({ ...filters, decisions: toggle(filters.decisions, value as Decision) }) },
    { id: 'status', legend: 'Status proposal', options: PROPOSAL_STATUSES.map((value) => ({ value, label: PROPOSAL_STATUS_LABEL[value] })), selected: filters.statuses, onToggle: (value: string) => apply({ ...filters, statuses: toggle(filters.statuses, value as ProposalStatus) }) },
    { id: 'platform', legend: 'Platform', options: platforms.map((value) => ({ value, label: value })), selected: filters.platforms, onToggle: (value: string) => apply({ ...filters, platforms: toggle(filters.platforms, value) }), empty: 'Belum ada platform.' },
  ]

  return <div className="ny-page ny-page--jobs">
    <h1 className="ny-sr-only">{PAGE}</h1>
    <p className="ny-sr-only" role="status" aria-live="polite">{list.status === 'pending' ? 'Memuat daftar analisis…' : announcement}</p>
    <Tabs value={tab} onValueChange={(value) => setTab(value as JobTab)} className="ny-job-tabs">
      <TabsList aria-label="Bagian Job Analyzer" className="ny-job-tablist">
        {TABS.map((item) => <TabsTrigger key={item.id} value={item.id} ref={item.id === 'dashboard' ? dashboardTab : undefined}>
          {item.label}{item.id === 'dashboard' && list.status === 'ready' && jobs.length > 0 && <span className="ny-tab-count ny-num" aria-hidden="true">{jobs.length}</span>}
        </TabsTrigger>)}
      </TabsList>

      {stale && tab !== 'settings' && <div className="ny-banner" data-tone="warning" role="alert">
        <span>Gagal memuat ulang daftar analisis. Menampilkan data terakhir{fetchedAt ? <> pukul <span className="ny-num">{formatTime(fetchedAt)}</span></> : null}.</span>
        <button type="button" className="ny-link-button" onClick={refreshNow}>Coba lagi</button>
      </div>}

      {/* Mounted while hidden: the form keeps its screenshots (they are not in the saved draft) across tabs. */}
      <TabsContent value="analyzer" forceMount hidden={tab !== 'analyzer'} className="ny-job-panel">
        <div className="ny-job-layout">
          <div className="ny-job-side"><JobForm onQueued={(id) => { list.refresh(); setOpen(id) }}/></div>
          <section className="ny-job-recent" aria-labelledby="ny-job-recent-title" aria-busy={list.status === 'pending' || undefined}>
            <div className="ny-content-list-head">
              <h2 id="ny-job-recent-title" className="ny-content-panel-title">Analisis terbaru</h2>
              {list.status === 'ready' && jobs.length > 0 && <Button variant="ghost" className="ny-job-see-all" onClick={showAll}>
                <span>Lihat semua (<span className="ny-num">{jobs.length}</span>)</span><ArrowRight {...CONTROL_ICON}/>
              </Button>}
            </div>
            {recent}
          </section>
        </div>
      </TabsContent>

      {/* Mounted while hidden as well, so "/" can focus its search field in the same render that shows it. */}
      <TabsContent value="dashboard" forceMount hidden={tab !== 'dashboard'} className="ny-job-panel">
        <PageToolbar
          leading={<PeriodPicker range={range} years={yearsOf(jobs)} onChange={(next) => apply(filters, next)}/>}
          search={{ id: 'ny-job-search', value: filters.query, onChange: (query) => apply({ ...filters, query }), label: 'Cari lowongan', placeholder: 'Cari judul, platform, tag…', inputRef: searchRef, shortcut: true }}
          filter={<FilterPopover open={filterOpen} onOpenChange={setFilterOpen} label="Filter proposal" count={filterCount(filters)} onReset={resetFilters} sections={sections}/>}
          sync={list.status === 'pending' ? undefined : { fetchedAt, stale, busy: manual && list.refreshing, onRefresh: refreshNow, scope: 'daftar proposal' }}
          actions={<DataActions onMessage={setDataMessage} onImported={list.refresh}/>}
          chips={<ActiveFilterChips chips={jobChips(filters)} onChange={(next) => apply(next)} onReset={resetFilters}/>}/>
        {dataMessage && <p className={dataMessage.ok ? 'ny-form-success' : 'ny-form-error'} role={dataMessage.ok ? 'status' : 'alert'}>{dataMessage.text}</p>}
        {list.status === 'pending' ? <JobCardSkeleton rows={6}/>
          : failed || <JobDashboard jobs={jobs} shown={shown} filtering={isFiltering(filters)} range={range} onOpen={setOpen} onResetFilters={resetFilters}
            onAllTime={() => apply(filters, { ...range, period: 'all' })} onAnalyze={() => setTab('analyzer')}/>}
      </TabsContent>

      <TabsContent value="settings" className="ny-job-panel">
        <JobSettingsCard/>
      </TabsContent>
    </Tabs>

    {open && <JobDetail key={open} id={open} summary={jobs.find((job) => job.id === open)} onClose={close} onChanged={list.refresh} returnFocus={returnFocus}/>}
  </div>
}
