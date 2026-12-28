import { Clock, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '../api.ts'
import { Button, CARD_ICON, CONTROL_ICON, PageToolbar, Select, Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { useHotkeys } from '../design/use-hotkeys.ts'
import { formatRelative, formatTime } from '../format.ts'
import { describeFailure } from '../request-state.ts'
import { RadarCard, RadarCardSkeleton, type MarkField } from './radar/RadarCard.tsx'
import { RadarDetail } from './radar/RadarDetail.tsx'
import {
  CATEGORY_OPTIONS,
  cooldownMinutes,
  EMPTY_FILTERS,
  emptyText,
  isFiltering,
  MARK_OPTIONS,
  markAnnouncement,
  PAGE_SIZE,
  radarPath,
  withMark,
  type MarkFilter,
  type MarkState,
  type RadarFilters,
  type RadarJob,
  type RadarList,
} from './radar/radar-model.ts'

// Job Radar (Owner, Admin and PM, as Job Analyzer; guard see.radar in App.tsx): remote UI/UX and developer
// openings the API pulls from free public job APIs every two hours. The team marks them (Tandai, Dilamar, a
// note), shared by the whole workspace and kept in Postgres. Filters live in this component only (no
// localStorage, nothing in the address).
//
// Laid out like its sibling Job Analyzer: the page name is the top bar breadcrumb plus a hidden h1 (no hero);
// the three views (Semua lowongan, Ditandai, Dilamar) are Radix tabs with their counts; one PageToolbar holds the
// category (segmented), the source, the search ("/") and Segarkan; then the list head (with the last sync, or
// what the last Segarkan did, in one reserved line) and compact rows. A row opens the detail sheet.

const PAGE = 'Remote Job Radar'
/** Teammates' marks show up without a reload. */
const POLL_MS = 60_000
/** The API answers at most this many rows at once (NAYA_RADAR_PAGE_MAX). */
const MAX_LIMIT = 100

type ListState = { status: 'pending' } | { status: 'ready'; data: RadarList; stale?: boolean } | { status: 'failed'; message: string }

/** The record without one key (a card's pending action or error once it is over). */
function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  return await response.json().catch(() => ({})) as T & { error?: string }
}

export function Radar() {
  const [filters, setFilters] = useState<RadarFilters>(EMPTY_FILTERS)
  const [query, setQuery] = useState('')
  const [list, setList] = useState<ListState>({ status: 'pending' })
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'danger'; text: string }>()
  const [busy, setBusy] = useState<Record<string, MarkField>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [announcement, setAnnouncement] = useState('')
  // The opening shown in the sheet: its id, and the last copy seen (it stays open when a mark drops it from the view).
  const [openId, setOpenId] = useState<string>()
  const [openCopy, setOpenCopy] = useState<RadarJob>()
  const [, setTick] = useState(0)
  const request = useRef(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const shown = list.status === 'ready' ? list.data.jobs.length : 0
  const shownRef = useRef(shown)
  shownRef.current = shown

  useHotkeys({ '/': () => searchRef.current?.focus() })

  // The search waits for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.query === query ? current : { ...current, query })), 300)
    return () => clearTimeout(timer)
  }, [query])

  /** Loads the list from the top; `limit` keeps "Muat lebih banyak" rows across a refresh. Stale answers are dropped. */
  const load = useCallback(async (next: RadarFilters, limit = PAGE_SIZE, quiet = false) => {
    const id = ++request.current
    if (!quiet) setLoading(true)
    try {
      const response = await apiFetch(radarPath(next, 0, Math.min(MAX_LIMIT, Math.max(PAGE_SIZE, limit))))
      const body = await readJson<RadarList>(response)
      if (id !== request.current) return
      if (!response.ok) throw new Error(describeFailure(response.status, body.error))
      setList({ status: 'ready', data: body })
    } catch (error) {
      if (id !== request.current) return
      const message = error instanceof Error && error.message ? error.message : describeFailure(undefined)
      setList((current) => (current.status === 'ready' ? { ...current, stale: true } : { status: 'failed', message: error instanceof TypeError ? describeFailure(undefined) : message }))
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [])

  useEffect(() => { void load(filters) }, [filters, load])

  // A quiet re-read every minute while the tab is visible (rows already loaded are kept).
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      if (shownRef.current <= MAX_LIMIT) void load(filters, shownRef.current, true)
      setTick((value) => value + 1)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [filters, load])

  const change = (patch: Partial<RadarFilters>) => setFilters((current) => ({ ...current, ...patch }))
  const reset = () => { setQuery(''); setFilters(EMPTY_FILTERS) }

  const loadMore = async () => {
    if (list.status !== 'ready' || list.data.nextOffset === null) return
    const id = ++request.current
    setLoadingMore(true)
    try {
      const response = await apiFetch(radarPath(filters, list.data.nextOffset))
      const body = await readJson<RadarList>(response)
      if (id !== request.current) return
      if (!response.ok) throw new Error(describeFailure(response.status, body.error))
      setList((current) => (current.status === 'ready' ? { status: 'ready', data: { ...body, jobs: [...current.data.jobs, ...body.jobs.filter((job) => !current.data.jobs.some((row) => row.id === job.id))] } } : current))
      setAnnouncement(`${body.jobs.length} lowongan lagi dimuat.`)
    } catch (error) {
      if (id === request.current) setNotice({ tone: 'danger', text: error instanceof Error && error.message ? error.message : describeFailure(undefined) })
    } finally {
      if (id === request.current) setLoadingMore(false)
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    setNotice(undefined)
    try {
      const response = await apiFetch('/api/radar/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      const body = await readJson<{ report?: { inserted: number; sources: { status: string }[] } }>(response)
      if (response.status === 429) {
        setNotice({ tone: 'info', text: body.error ?? 'Radar baru saja disinkronkan. Coba lagi sebentar lagi.' })
      } else if (!response.ok) {
        setNotice({ tone: 'danger', text: describeFailure(response.status, body.error) })
      } else {
        const failed = body.report?.sources.filter((source) => source.status === 'error').length ?? 0
        const added = body.report?.inserted ?? 0
        setNotice({ tone: failed ? 'warning' : 'info', text: `Radar disinkronkan: ${added} lowongan baru.${failed ? ` ${failed} sumber gagal dibaca, dicoba lagi nanti.` : ''}` })
        await load(filters, shownRef.current, true)
      }
    } catch {
      setNotice({ tone: 'danger', text: describeFailure(undefined) })
    } finally {
      setRefreshing(false)
    }
  }
  // A notice fades after a while; the cooldown one stays until then too.
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(undefined), 10_000)
    return () => clearTimeout(timer)
  }, [notice])

  const mark = async (job: RadarJob, field: MarkField, value: boolean | string | null) => {
    setBusy((current) => ({ ...current, [job.id]: field }))
    setErrors((current) => without(current, job.id))
    try {
      const response = await apiFetch(`/api/radar/${encodeURIComponent(job.id)}/mark`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [field]: value }) })
      const body = await readJson<MarkState>(response)
      if (!response.ok) throw new Error(describeFailure(response.status, body.error))
      setList((current) => (current.status === 'ready' ? { ...current, data: { ...current.data, jobs: withMark(current.data.jobs, body) } } : current))
      setOpenCopy((current) => (current?.id === body.id ? { ...current, ...body } : current))
      setAnnouncement(markAnnouncement(job, field, body))
      // Counts (and the Ditandai / Dilamar lists) follow from the server.
      void load(filters, shownRef.current, true)
    } catch (error) {
      setErrors((current) => ({ ...current, [job.id]: error instanceof Error && error.message ? error.message : describeFailure(undefined) }))
    } finally {
      setBusy((current) => without(current, job.id))
    }
  }

  const data = list.status === 'ready' ? list.data : null
  const sources = data?.sources ?? []
  const activeSources = sources.filter((source) => source.count > 0 || source.id === filters.source)
  const cooldown = cooldownMinutes(data?.refreshAvailableAt ?? null)
  const synced = data?.lastSyncedAt
  // Filters that hide openings (the mark tabs are views, not filters to reset).
  const narrowed = isFiltering({ ...filters, mark: 'all' })
  const empty = data ? emptyText(filters, data.counts.category.all + data.counts.mark.saved + data.counts.mark.applied > 0) : null
  const onMark = (target: RadarJob, field: MarkField, value: boolean | string | null) => { void mark(target, field, value) }

  // The sheet shows the row as the list has it now; once a mark drops it from the view, the last copy seen.
  const listed = openId ? data?.jobs.find((job) => job.id === openId) : undefined
  if (listed && listed !== openCopy) setOpenCopy(listed)
  const detail = openId ? listed ?? (openCopy?.id === openId ? openCopy : undefined) : undefined
  const openDetail = (job: RadarJob) => { setOpenCopy(job); setOpenId(job.id) }
  const closeDetail = useCallback(() => setOpenId(undefined), [])
  // Back to the row that opened the sheet (it may have been drawn again by a poll since).
  const returnFocus = useCallback(() => (openId ? document.querySelector<HTMLElement>(`[data-radar-id="${CSS.escape(openId)}"] .ny-radar-row-open`) : null), [openId])

  let body
  if (list.status === 'pending') body = <RadarCardSkeleton/>
  else if (list.status === 'failed') {
    body = <StatePanel title="Job Radar belum bisa dimuat" tone="danger" alert
      action={<Button onClick={() => { setList({ status: 'pending' }); void load(filters) }} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>{list.message}</StatePanel>
  } else if (list.data.jobs.length === 0) {
    // Nothing because of a filter: the quiet dashed box with "Reset filter" (as Job Analyzer and Tugas Saya);
    // nothing in this view at all: a state panel.
    body = narrowed
      ? <div className="ny-list-empty"><p><strong>{empty!.title}</strong></p><p>{empty!.body}</p><button type="button" className="ny-link-button" onClick={reset}>Reset filter</button></div>
      : <StatePanel title={empty!.title}>{empty!.body}</StatePanel>
  } else {
    body = <>
      <div className="ny-radar-list" data-loading={loading || undefined}>
        {list.data.jobs.map((job) => <RadarCard key={job.id} job={job} busy={busy[job.id]} error={errors[job.id]} onMark={onMark} onOpen={openDetail}/>)}
      </div>
      {list.data.nextOffset !== null && <div className="ny-radar-more">
        <Button onClick={() => { void loadMore() }} loading={loadingMore} loadingLabel="Memuat lowongan berikutnya…">Muat lebih banyak</Button>
        <span className="ny-content-count ny-num">{list.data.jobs.length} dari {list.data.total}</span>
      </div>}
    </>
  }

  const statusText = list.status === 'pending' ? 'Memuat lowongan…' : announcement || (data ? `${data.total} lowongan ditampilkan.` : '')
  const syncLine = <p className="ny-radar-sync" data-tone={notice?.tone}>
    {notice
      ? <span role="status">{notice.text}</span>
      : <><Clock {...CARD_ICON}/><span>{synced ? <>Terakhir disinkronkan <span className="ny-num">{formatTime(synced)}</span> ({formatRelative(synced)})</> : list.status === 'pending' ? 'Memuat status sinkronisasi…' : 'Belum pernah disinkronkan.'}{cooldown && <> · Segarkan lagi dalam <span className="ny-num">{cooldown}</span> menit</>}</span></>}
  </p>

  return <div className="ny-page ny-page--radar">
    <h1 className="ny-sr-only">{PAGE}</h1>
    <p className="ny-sr-only" role="status" aria-live="polite">{statusText}</p>
    <Tabs value={filters.mark} onValueChange={(mark) => change({ mark: mark as MarkFilter })} className="ny-job-tabs">
      <TabsList aria-label="Status penanda" className="ny-job-tablist">
        {MARK_OPTIONS.map((option) => <TabsTrigger key={option.value} value={option.value}>
          {option.label}{data && <><span className="ny-tab-count ny-num">{data.counts.mark[option.value]}</span><span className="ny-sr-only"> lowongan</span></>}
        </TabsTrigger>)}
      </TabsList>

      <PageToolbar
        leading={<>
          <div className="ny-segmented ny-segmented--compact ny-radar-category" role="group" aria-label="Kategori">
            {CATEGORY_OPTIONS.map((option) => <Button key={option.value} pressed={filters.category === option.value} onClick={() => change({ category: option.value })}>
              <span>{option.label}</span>{data && <><span className="ny-tab-count ny-num">{data.counts.category[option.value]}</span><span className="ny-sr-only"> lowongan</span></>}
            </Button>)}
          </div>
          <Select label="Sumber" className="ny-radar-source" value={filters.source} onValueChange={(source) => change({ source })}
            options={[{ value: 'all', label: 'Semua sumber' }, ...activeSources.map((source) => ({ value: source.id, label: `${source.label} · ${source.count}`, textValue: source.label }))]}/>
        </>}
        search={{ id: 'ny-radar-search', value: query, onChange: setQuery, label: 'Cari lowongan', placeholder: 'Cari judul, perusahaan, tag…', inputRef: searchRef, shortcut: true }}
        actions={<>
          <Button className="ny-radar-refresh" onClick={() => { void refresh() }} loading={refreshing} loadingLabel="Menyinkronkan radar…" icon={<RefreshCw {...CONTROL_ICON}/>}
            aria-describedby="ny-radar-refresh-hint">Segarkan</Button>
          <span id="ny-radar-refresh-hint" className="ny-sr-only">Mengambil lowongan terbaru dari semua sumber. Bisa sekali setiap lima menit.</span>
        </>}/>

      {list.status === 'ready' && list.stale && <div className="ny-banner" data-tone="warning" role="alert">
        <span>Gagal memuat ulang Job Radar. Menampilkan data terakhir{data ? <> pukul <span className="ny-num">{formatTime(data.fetchedAt)}</span></> : null}.</span>
        <button type="button" className="ny-link-button" onClick={() => { void load(filters, shown) }}>Coba lagi</button>
      </div>}

      {/* One panel per view; only the chosen one is drawn (Radix keeps the others as empty, hidden panels). */}
      {MARK_OPTIONS.map((option) => <TabsContent key={option.value} value={option.value} className="ny-job-panel">
        {option.value === filters.mark && <section className="ny-radar-results" aria-labelledby="ny-radar-list-title" aria-busy={list.status === 'pending' || loading || undefined}>
          <div className="ny-content-list-head">
            <h2 id="ny-radar-list-title" className="ny-content-panel-title">Daftar lowongan</h2>
            {syncLine}
          </div>
          {body}
        </section>}
      </TabsContent>)}
    </Tabs>

    {detail && <RadarDetail key={detail.id} job={detail} source={sources.find((source) => source.id === detail.source)} busy={busy[detail.id]} error={errors[detail.id]}
      onMark={onMark} onClose={closeDetail} returnFocus={returnFocus}/>}
  </div>
}
