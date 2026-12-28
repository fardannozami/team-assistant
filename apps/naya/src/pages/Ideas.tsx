import { ChevronRight, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Badge, Button, CARD_ICON, CONTROL_ICON } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { formatDateTime, formatRelative, formatTime } from '../format.ts'
import { usePolling } from '../polling.ts'
import { IDEA_STATUS_META, isPending, verdictOf, type IdeaSummary } from './ideas/idea-model.ts'
import { IdeaDetail } from './ideas/IdeaDetail.tsx'
import { IdeaForm } from './ideas/IdeaForm.tsx'
import { JobCardSkeleton } from './jobs/JobCard.tsx'

// Cek Laku (Owner, Admin and PM; guard see.ideas in App.tsx): an idea and its target market go to a simulated
// marketing council, run by Claude Code on the server (claude-worker/discuss.py). Laid out as Job Analyzer's first
// tab, with its card and sheet styles: the form on the left, every check on the right, the outcome in a sheet.

function IdeaCard({ check, onOpen }: { check: IdeaSummary; onOpen: (id: string) => void }) {
  const run = check.status !== 'done' ? IDEA_STATUS_META[check.status] : undefined
  const verdict = check.score !== null ? verdictOf(check.score) : undefined
  const label = [`${check.idea}.`, `Target ${check.target}.`, run && `${run.label}.`, verdict && `Skor ${check.score} dari 100, ${verdict.label}.`, 'Buka hasil cek.'].filter(Boolean).join(' ')
  return <button type="button" className="ny-job-card" data-idea-id={check.id} data-status={check.status} aria-label={label} onClick={() => onOpen(check.id)}>
    <span className="ny-job-card-main">
      <span className="ny-job-card-title">{check.idea}</span>
      <span className="ny-job-card-meta">
        <span className="ny-job-card-meta-text">{check.target}</span>
        <span className="ny-job-card-when" title={`${check.createdBy ? `${check.createdBy} · ` : ''}${formatDateTime(check.createdAt)}`}>{formatRelative(check.createdAt)}</span>
      </span>
      {check.status === 'failed' && check.error && <span className="ny-job-card-error"><TriangleAlert {...CARD_ICON}/><span>{check.error}</span></span>}
    </span>
    <span className="ny-job-card-badges" aria-hidden="true">
      {run && <Badge tone={run.tone} icon={check.status === 'running' ? <LoaderCircle {...CARD_ICON} className="ny-spin"/> : undefined}>{run.label}</Badge>}
      {verdict && <Badge tone={verdict.tone}><span className="ny-num">{check.score}</span> · {verdict.label}</Badge>}
    </span>
    <ChevronRight {...CARD_ICON} className="ny-job-card-chevron"/>
  </button>
}

export function Ideas() {
  const [open, setOpen] = useState<string>()
  // Faster while a check is waiting or running, so its outcome shows soon after.
  const [busy, setBusy] = useState(false)
  const list = usePolling<{ checks: IdeaSummary[]; fetchedAt: string }>('/api/ideas', busy ? 5_000 : 30_000)
  const checks = list.status === 'ready' ? list.data.checks : []
  const pending = checks.some(isPending)
  if (pending !== busy) setBusy(pending)
  const close = useCallback(() => setOpen(undefined), [])
  const returnFocus = useCallback(() => (open ? document.querySelector<HTMLElement>(`[data-idea-id="${CSS.escape(open)}"]`) : null), [open])

  let content
  if (list.status === 'pending') content = <><p className="ny-sr-only" role="status">Memuat daftar cek…</p><JobCardSkeleton/></>
  else if (list.status === 'failed') {
    content = <StatePanel title="Daftar cek belum bisa dimuat" tone="danger" alert
      action={<Button onClick={list.refresh} disabled={list.refreshing} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>
      {list.message || 'API daily tidak bisa dihubungi.'} Naya mencoba lagi otomatis.
    </StatePanel>
  } else if (checks.length === 0) content = <div className="ny-list-empty"><p>Belum ada ide yang dicek. Hasilnya muncul di sini.</p></div>
  else content = <div className="ny-job-list">{checks.map((check) => <IdeaCard key={check.id} check={check} onOpen={setOpen}/>)}</div>

  return <div className="ny-page ny-page--jobs">
    <h1 className="ny-sr-only">Cek Laku</h1>
    {list.status === 'ready' && list.stale && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang daftar cek. Menampilkan data pukul <span className="ny-num">{formatTime(list.data.fetchedAt)}</span>.</span>
      <button type="button" className="ny-link-button" onClick={list.refresh}>Coba lagi</button>
    </div>}
    <div className="ny-job-layout">
      <div className="ny-job-side"><IdeaForm onQueued={(id) => { list.refresh(); setOpen(id) }}/></div>
      <section className="ny-job-recent" aria-labelledby="ny-idea-list-title" aria-busy={list.status === 'pending' || undefined}>
        <div className="ny-content-list-head"><h2 id="ny-idea-list-title" className="ny-content-panel-title">Hasil cek</h2></div>
        {content}
      </section>
    </div>
    {open && <IdeaDetail key={open} id={open} summary={checks.find((check) => check.id === open)} onClose={close} onChanged={list.refresh} returnFocus={returnFocus}/>}
  </div>
}
