import { Clock, RefreshCw, Search, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '../api.ts'
import { Button, CARD_ICON, CONTROL_ICON, Input, Select } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { useHotkeys } from '../design/use-hotkeys.ts'
import { formatRelative, formatTime } from '../format.ts'
import { describeFailure } from '../request-state.ts'
import { RadarCard, RadarCardSkeleton, type MarkField } from './radar/RadarCard.tsx'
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
  type MarkState,
  type RadarFilters,
  type RadarJob,
  type RadarList,
} from './radar/radar-model.ts'

// Job Radar (Owner, Admin and PM, as Job Analyzer; guard see.radar in App.tsx): remote UI/UX and developer
// openings the API pulls from free public job APIs every two hours. The team marks them (Tandai, Dilamar, a
// note), shared by the whole workspace and kept in Postgres. Filters live in this component only (no
// localStorage, nothing in the address).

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

  let body
  if (list.status === 'pending') body = <RadarCardSkeleton/>
  else if (list.status === 'failed') {
    body = <StatePanel title="Job Radar belum bisa dimuat" tone="danger" alert
      action={<Button onClick={() => { setList({ status: 'pending' }); void load(filters) }} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>{list.message}</StatePanel>
  } else if (list.data.jobs.length === 0) {
    body = <div className="ny-list-empty ny-radar-empty">
      <p className="ny-radar-empty-title">{empty!.title}</p>
      <p>{empty!.body}</p>
      {narrowed && <Button variant="ghost" onClick={reset}>Reset filter</Button>}
    </div>
  } else {
    body = <>
      <div className="ny-radar-list" data-loading={loading || undefined}>
        {list.data.jobs.map((job) => <RadarCard key={job.id} job={job} source={sources.find((source) => source.id === job.source)} busy={busy[job.id]} error={errors[job.id]} onMark={(target, field, value) => { void mark(target, field, value) }}/>)}
      </div>
      {list.data.nextOffset !== null && <div className="ny-radar-more">
        <Button onClick={() => { void loadMore() }} loading={loadingMore} loadingLabel="Memuat lowongan berikutnya…">Muat lebih banyak</Button>
        <span className="ny-radar-more-count ny-num">{list.data.jobs.length} dari {list.data.total}</span>
      </div>}
    </>
  }

  const statusText = list.status === 'pending' ? 'Memuat lowongan…' : announcement || (data ? `${data.total} lowongan ditampilkan.` : '')

  return <div className="ny-page ny-page--radar">
    <div className="ny-radar-head">
      <div className="ny-radar-heading">
        <h1 className="ny-radar-title">{PAGE}</h1>
        <p className="ny-radar-subtitle">Lowongan remote UI/UX dan Developer dari sumber publik gratis. Penanda Ditandai dan Dilamar dibagi ke seluruh tim.</p>
        <p className="ny-radar-sync" data-tone={notice?.tone}>
          {notice
            ? <span role="status">{notice.text}</span>
            : <><Clock {...CARD_ICON}/><span>{synced ? <>Terakhir disinkronkan <span className="ny-num">{formatTime(synced)}</span> ({formatRelative(synced)})</> : list.status === 'pending' ? 'Memuat status sinkronisasi…' : 'Belum pernah disinkronkan.'}{cooldown && <span className="ny-radar-cooldown"> · Segarkan lagi dalam <span className="ny-num">{cooldown}</span> menit</span>}</span></>}
        </p>
      </div>
      <Button className="ny-radar-refresh" onClick={() => { void refresh() }} loading={refreshing} loadingLabel="Menyinkronkan radar…" icon={<RefreshCw {...CONTROL_ICON}/>}
        aria-describedby="ny-radar-refresh-hint">Segarkan</Button>
      <span id="ny-radar-refresh-hint" className="ny-sr-only">Mengambil lowongan terbaru dari semua sumber. Bisa sekali setiap lima menit.</span>
    </div>

    <div className="ny-radar-filters">
      <div className="ny-radar-segment" role="group" aria-label="Kategori">
        {CATEGORY_OPTIONS.map((option) => <Button key={option.value} pressed={filters.category === option.value} onClick={() => change({ category: option.value })}>
          <span>{option.label}</span><span className="ny-radar-count ny-num" aria-label={`${data?.counts.category[option.value] ?? 0} lowongan`}>{data ? data.counts.category[option.value] : '–'}</span>
        </Button>)}
      </div>
      <div className="ny-radar-segment" role="group" aria-label="Status penanda">
        {MARK_OPTIONS.map((option) => <Button key={option.value} pressed={filters.mark === option.value} onClick={() => change({ mark: option.value })}>
          <span>{option.label}</span><span className="ny-radar-count ny-num" aria-label={`${data?.counts.mark[option.value] ?? 0} lowongan`}>{data ? data.counts.mark[option.value] : '–'}</span>
        </Button>)}
      </div>
      <Select label="Sumber" className="ny-radar-source" value={filters.source} onValueChange={(source) => change({ source })}
        options={[{ value: 'all', label: 'Semua sumber' }, ...activeSources.map((source) => ({ value: source.id, label: `${source.label} · ${source.count}`, textValue: source.label }))]}/>
      <div className="ny-radar-search" role="search">
        <label className="ny-sr-only" htmlFor="ny-radar-search">Cari lowongan</label>
        <Input id="ny-radar-search" ref={searchRef} wrapperClassName="ny-radar-search-field" type="search" value={query} autoComplete="off"
          onChange={(event) => setQuery(event.target.value)} placeholder="Cari judul, perusahaan, tag…"
          leading={<Search {...CONTROL_ICON}/>}
          trailing={query ? <button type="button" className="ny-input-clear" onClick={() => { setQuery(''); searchRef.current?.focus() }} aria-label="Hapus pencarian"><X {...CARD_ICON}/></button> : <kbd className="ny-kbd ny-pagebar-kbd" aria-hidden="true">/</kbd>}/>
      </div>
    </div>

    {list.status === 'ready' && list.stale && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang Job Radar. Menampilkan data terakhir{data ? <> pukul <span className="ny-num">{formatTime(data.fetchedAt)}</span></> : null}.</span>
      <button type="button" className="ny-link-button" onClick={() => { void load(filters, shown) }}>Coba lagi</button>
    </div>}

    <p className="ny-sr-only" role="status" aria-live="polite">{statusText}</p>
    <section className="ny-radar-results" aria-label="Daftar lowongan" aria-busy={list.status === 'pending' || loading || undefined}>{body}</section>
  </div>
}
