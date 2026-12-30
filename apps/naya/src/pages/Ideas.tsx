import { ChevronRight, Clock, LoaderCircle, Plus, RefreshCw, Search, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, CARD_ICON, CONTROL_ICON, Dialog, Input } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { COMPACT, useMediaQuery } from '../design/use-media-query.ts'
import { formatDateTime, formatRelative, formatTime } from '../format.ts'
import { usePolling } from '../polling.ts'
import { ideaFromHash } from '../routes.ts'
import { categoryOf, EMPTY_DRAFT, IDEA_CATEGORIES, IDEA_FORM_LEAD, IDEA_STATUS_META, isPending, searchIdeas, verdictOf, type IdeaCategory, type IdeaSummary } from './ideas/idea-model.ts'
import { IdeaDetail } from './ideas/IdeaDetail.tsx'
import { IdeaForm } from './ideas/IdeaForm.tsx'
import { ScoreRing } from './ideas/ScoreRing.tsx'
import { JobCardSkeleton } from './jobs/JobCard.tsx'

// Cek Laku (Owner, Admin and PM; guard see.ideas in App.tsx): an idea and its target market go to a simulated
// marketing council, run by Claude Code on the server (claude-worker/discuss.py). From 1024px the form stays in view
// on the left with the results on the right; below that the results come first and the form opens in a dialog.

const RUN_ICON = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const

function IdeaCard({ check, onOpen }: { check: IdeaSummary; onOpen: (id: string) => void }) {
  const run = check.status !== 'done' ? IDEA_STATUS_META[check.status] : undefined
  const verdict = check.score !== null ? verdictOf(check.score) : undefined
  const label = [`${check.idea}.`, `Target ${check.target}.`, run && `${run.label}.`, verdict && `Skor ${check.score} dari 100, ${verdict.label}.`, 'Buka hasil cek.'].filter(Boolean).join(' ')
  const state = run ?? verdict
  return <button type="button" className="ny-idea-card" data-idea-id={check.id} data-status={check.status} aria-label={label} onClick={() => onOpen(check.id)}>
    {verdict && !run ? <ScoreRing score={check.score!} tone={verdict.tone}/>
      : <span className="ny-idea-ring" data-tone={run?.tone ?? 'neutral'} data-run aria-hidden="true">
        {check.status === 'running' ? <LoaderCircle {...RUN_ICON} className="ny-spin"/> : check.status === 'failed' ? <TriangleAlert {...RUN_ICON}/> : <Clock {...RUN_ICON}/>}
      </span>}
    <span className="ny-idea-card-main">
      <span className="ny-idea-card-title">{check.idea}</span>
      <span className="ny-idea-card-target">{check.target}</span>
      {check.status === 'failed' && check.error && <span className="ny-idea-card-error">{check.error}</span>}
      <span className="ny-idea-card-foot">
        {state && <span className="ny-idea-verdict" data-tone={state.tone}>{state.label}</span>}
        <span title={`${check.createdBy ? `${check.createdBy} · ` : ''}${formatDateTime(check.createdAt)}`}>{formatRelative(check.createdAt)}</span>
      </span>
    </span>
    <ChevronRight {...CARD_ICON} className="ny-idea-card-chevron"/>
  </button>
}

export function Ideas() {
  const compact = useMediaQuery(COMPACT)
  // A WhatsApp link names the check to open (#/ideas/<id>); closing it takes the name out of the address again.
  const [open, setOpen] = useState(() => ideaFromHash(window.location.hash))
  useEffect(() => {
    const onHashChange = () => { const id = ideaFromHash(window.location.hash); if (id) setOpen(id) }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  const [composing, setComposing] = useState(false)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<IdeaCategory>()
  // Faster while a check is waiting or running, so its outcome shows soon after.
  const [busy, setBusy] = useState(false)
  const list = usePolling<{ checks: IdeaSummary[]; fetchedAt: string }>('/api/ideas', busy ? 5_000 : 30_000)
  const checks = list.status === 'ready' ? list.data.checks : []
  const pending = checks.some(isPending)
  if (pending !== busy) setBusy(pending)
  const close = useCallback(() => {
    if (ideaFromHash(window.location.hash)) window.history.replaceState(null, '', '#/ideas')
    setOpen(undefined)
  }, [])
  const returnFocus = useCallback(() => (open ? document.querySelector<HTMLElement>(`[data-idea-id="${CSS.escape(open)}"]`) : null), [open])

  const reset = () => { setQuery(''); setCategory(undefined) }
  // A new idea must be seen in the list, whatever was filtered before.
  const queued = (id: string) => { reset(); setComposing(false); list.refresh(); setOpen(id) }

  const found = searchIdeas(checks, query)
  const shown = category ? found.filter((check) => categoryOf(check) === category) : found
  const count = (key: IdeaCategory) => found.filter((check) => categoryOf(check) === key).length
  const categories = IDEA_CATEGORIES.filter((item) => !item.optional || item.key === category || checks.some((check) => categoryOf(check) === item.key))

  let content
  if (list.status === 'pending') content = <><p className="ny-sr-only" role="status">Memuat daftar cek…</p><JobCardSkeleton/></>
  else if (list.status === 'failed') {
    content = <StatePanel title="Daftar cek belum bisa dimuat" tone="danger" alert
      action={<Button onClick={list.refresh} disabled={list.refreshing} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>
      {list.message || 'API daily tidak bisa dihubungi.'} Naya mencoba lagi otomatis.
    </StatePanel>
  } else if (checks.length === 0) content = <div className="ny-list-empty"><p>Belum ada ide yang dicek. Hasilnya muncul di sini.</p></div>
  else content = <>
    <div className="ny-idea-tools">
      <Input id="ny-idea-search" type="search" leading={<Search {...CONTROL_ICON}/>} wrapperClassName="ny-idea-search" aria-label="Cari ide" placeholder="Cari ide atau target market" value={query} onChange={(event) => setQuery(event.target.value)}/>
      <div className="ny-idea-filters" role="group" aria-label="Filter kategori">
        <button type="button" className="ny-idea-filter" aria-pressed={!category} onClick={() => setCategory(undefined)}>Semua <span className="ny-num">{found.length}</span></button>
        {categories.map((item) => <button key={item.key} type="button" className="ny-idea-filter" data-tone={item.tone} aria-pressed={category === item.key}
          onClick={() => setCategory(category === item.key ? undefined : item.key)}>{item.label} <span className="ny-num">{count(item.key)}</span></button>)}
      </div>
    </div>
    <p className="ny-sr-only" role="status">{shown.length} ide ditampilkan</p>
    {shown.length > 0
      ? <div className="ny-idea-list">{shown.map((check) => <IdeaCard key={check.id} check={check} onOpen={setOpen}/>)}</div>
      : <div className="ny-list-empty"><p>{query.trim() ? 'Tidak ada ide yang cocok.' : 'Belum ada ide di kategori ini.'}</p><Button onClick={reset}>Tampilkan semua</Button></div>}
  </>

  const form = <IdeaForm draft={draft} onDraft={setDraft} onQueued={queued}/>
  return <div className="ny-page ny-page--jobs">
    <h1 className="ny-sr-only">Cek Laku</h1>
    {list.status === 'ready' && list.stale && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang daftar cek. Menampilkan data pukul <span className="ny-num">{formatTime(list.data.fetchedAt)}</span>.</span>
      <button type="button" className="ny-link-button" onClick={list.refresh}>Coba lagi</button>
    </div>}
    <div className="ny-idea-layout">
      {!compact && <section className="ny-content-panel ny-idea-side" aria-labelledby="ny-idea-form-title">
        <div className="ny-content-panel-head">
          <h2 id="ny-idea-form-title" className="ny-content-panel-title">Cek ide baru</h2>
          <p className="ny-content-panel-lead">{IDEA_FORM_LEAD}</p>
        </div>
        {form}
      </section>}
      <section className="ny-idea-results" aria-labelledby="ny-idea-list-title" aria-busy={list.status === 'pending' || undefined}>
        <div className="ny-idea-results-head">
          <h2 id="ny-idea-list-title" className="ny-content-panel-title">Hasil cek</h2>
          {compact && <Button variant="primary" icon={<Plus {...CONTROL_ICON}/>} onClick={() => setComposing(true)}>Cek ide baru</Button>}
        </div>
        {content}
      </section>
    </div>
    {compact && composing && <Dialog title="Cek ide baru" description={IDEA_FORM_LEAD} closeLabel="Tutup formulir" dismissible={!draft.idea && !draft.target} onOpenChange={(next) => { if (!next) setComposing(false) }}>{form}</Dialog>}
    {open && <IdeaDetail key={open} id={open} summary={checks.find((check) => check.id === open)} onClose={close} onChanged={list.refresh} returnFocus={returnFocus}/>}
  </div>
}
