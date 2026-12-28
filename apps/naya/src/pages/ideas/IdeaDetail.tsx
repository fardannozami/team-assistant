import { Info, LoaderCircle, RefreshCw, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { Badge, Button, CARD_ICON, ConfirmDialog, CONTROL_ICON, CopyButton, Dialog, Skeleton } from '../../components/ny-ui/index.ts'
import { StatePanel } from '../../design/ny-ui.tsx'
import { COMPACT, useMediaQuery } from '../../design/use-media-query.ts'
import { formatDateTime } from '../../format.ts'
import { Markdown } from '../../markdown.tsx'
import { usePolling } from '../../polling.ts'
import { describeFailure } from '../../request-state.ts'
import { IDEA_STATUS_META, isPending, verdictOf, type IdeaCheck, type IdeaSummary } from './idea-model.ts'
import { ScoreRing } from './ScoreRing.tsx'

/** One check in the same side sheet as Job Analyzer: the council's outcome, with the idea and target beside it. */
export function IdeaDetail({ id, summary, onClose, onChanged, returnFocus }: {
  id: string
  /** The row from the list, until the full record has loaded. */
  summary?: IdeaSummary
  onClose: () => void
  onChanged: () => void
  returnFocus?: () => HTMLElement | null | undefined
}) {
  const compact = useMediaQuery(COMPACT)
  const [pollMs, setPollMs] = useState(5_000)
  const request = usePolling<IdeaCheck>(`/api/ideas/${id}`, pollMs)
  const check = request.status === 'ready' ? request.data : undefined
  const settled = check !== undefined && !isPending(check)
  const changed = useRef(onChanged)
  useEffect(() => { changed.current = onChanged })
  // Polled while the council sits; a finished check changes the list too.
  useEffect(() => {
    setPollMs(settled ? 0 : 5_000)
    if (settled) changed.current()
  }, [settled])
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const retry = async () => {
    setBusy(true)
    setError(undefined)
    const result = await apiPost(`/api/ideas/${id}/retry`)
    setBusy(false)
    if (!result.ok) return setError(result.message)
    setPollMs(5_000)
    request.refresh()
    onChanged()
  }
  const remove = async () => {
    setBusy(true)
    setError(undefined)
    try {
      const response = await apiFetch(`/api/ideas/${id}`, { method: 'DELETE' })
      const data = await response.json().catch(() => undefined) as { error?: string } | undefined
      if (!response.ok) return setError(describeFailure(response.status, data?.error))
      onChanged()
      onClose()
    } catch {
      setError(describeFailure(undefined))
    } finally {
      setBusy(false)
    }
  }

  const base = check ?? summary
  const title = base ? base.idea.split('\n')[0]!.slice(0, 160) : 'Cek Laku'
  const verdict = base?.score != null ? verdictOf(base.score) : undefined
  const run = base && base.status !== 'done' ? IDEA_STATUS_META[base.status] : undefined
  const crumb = base ? ['Cek Laku', base.createdBy ?? 'Tanpa nama', formatDateTime(base.createdAt)].join(' · ') : 'Cek Laku'

  // The score itself leads the body; the header only says what is still going on.
  const meta = base && run && <div className="ny-job-head-badges">
    <Badge tone={run.tone} icon={base.status === 'running' ? <LoaderCircle {...CARD_ICON} className="ny-spin"/> : undefined}>{run.label}</Badge>
  </div>
  const actions = check && <>
    {settled && <Button className="ny-job-head-action" aria-label="Cek ulang" icon={<RotateCcw {...CONTROL_ICON}/>} disabled={busy} onClick={() => void retry()}><span className="ny-job-head-label">Cek ulang</span></Button>}
    {check.status !== 'running' && <Button variant="danger" className="ny-job-head-action" aria-label="Hapus cek" icon={<Trash2 {...CONTROL_ICON}/>} disabled={busy} onClick={() => { setError(undefined); setConfirming(true) }}><span className="ny-job-head-label">Hapus</span></Button>}
  </>

  // Said only when it changed the total; otherwise the aspects simply add up to it.
  const fatal = check?.criteria.filter((item) => item.fatal) ?? []
  const capped = check?.score != null && check.criteria.reduce((sum, item) => sum + item.score, 0) > check.score

  let main
  if (check) {
    main = <div className="ny-drawer-main ny-job-main">
      {check.status === 'queued' && <p className="ny-banner" role="status"><Info {...CONTROL_ICON}/><span>Menunggu giliran. Ide dikerjakan satu per satu.</span></p>}
      {check.status === 'running' && <p className="ny-banner" role="status"><LoaderCircle {...CONTROL_ICON} className="ny-spin"/><span>Claude Code sedang meriset pasar dan menggelar sidang sejak {formatDateTime(check.startedAt ?? undefined)}. Paling lama 15 menit.</span></p>}
      {check.status === 'failed' && <p className="ny-banner" data-tone="danger" role="alert"><TriangleAlert {...CONTROL_ICON}/><span>{check.error || 'Cek gagal.'}</span></p>}
      {error && !confirming && <p className="ny-form-error" role="alert">{error}</p>}
      {check.summary && <section className="ny-idea-hero" data-tone={verdict?.tone} aria-labelledby="ny-idea-summary-title">
        {verdict && <ScoreRing score={check.score!} tone={verdict.tone} large/>}
        <h3 id="ny-idea-summary-title" className="ny-idea-hero-title">{verdict?.label ?? 'Kesimpulan'}{verdict && <span className="ny-idea-hero-score">Skor <span className="ny-num">{check.score}/100</span></span>}</h3>
        <p>{check.summary}</p>
      </section>}
      {check.criteria.length > 0 && <section className="ny-section" aria-labelledby="ny-idea-criteria-title">
        <h3 id="ny-idea-criteria-title" className="ny-section-title">Skor per aspek</h3>
        {capped && fatal.length > 0 && <div className="ny-note"><TriangleAlert {...CARD_ICON}/><p>Skor total dibatasi {check.score} karena ada kelemahan mendasar di: {fatal.map((item) => item.name.toLowerCase()).join(', ')}. Nilai aspek lain tidak bisa menutupinya.</p></div>}
        <ul className="ny-bars ny-idea-aspects">{check.criteria.map((item) => <li key={item.name} className="ny-bar-row" data-fatal={item.fatal || undefined}>
          <span className="ny-bar-label">{item.name}{item.fatal && <Badge tone="danger">Kelemahan mendasar</Badge>}</span>
          <span className="ny-bar-value ny-num">{item.score}/{item.max}</span>
          <span className="ny-bar-track" aria-hidden="true"><span className="ny-bar-fill" style={{ width: `${Math.round((item.score / item.max) * 100)}%` }}/></span>
          {item.reason && <span className="ny-bar-note">{item.reason}</span>}
        </li>)}</ul>
      </section>}
      {check.report && <section className="ny-section" aria-labelledby="ny-idea-report-title">
        <div className="ny-content-block-head">
          <h3 id="ny-idea-report-title" className="ny-section-title">Sidang dewan marketing</h3>
          <div className="ny-content-actions"><CopyButton text={check.report} label="Salin laporan"/></div>
        </div>
        <div className="ny-job-analysis"><Markdown text={check.report} className="ny-prose"/></div>
      </section>}
    </div>
  } else if (request.status === 'failed') {
    main = <div className="ny-drawer-main"><StatePanel title="Cek belum bisa dimuat" tone="danger" alert
      action={<Button onClick={request.refresh} disabled={request.refreshing} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>
      {request.message || 'API daily tidak bisa dihubungi.'}
    </StatePanel></div>
  } else {
    main = <div className="ny-drawer-main"><p className="ny-sr-only" role="status">Memuat hasil cek…</p><Skeleton width="40%" height={14}/><Skeleton width="100%" height={180}/></div>
  }

  const rail = check && <div className="ny-idea-input">
    <section className="ny-job-desc"><h3 className="ny-section-title">Ide</h3><p>{check.idea}</p></section>
    <section className="ny-job-desc"><h3 className="ny-section-title">Target market</h3><p>{check.target}</p></section>
    {check.advisors.length > 0 && <section className="ny-job-desc"><h3 className="ny-section-title">Penasihat (simulasi)</h3><p>{check.advisors.join(', ')}</p></section>}
  </div>

  return <Dialog variant="sheet" className="ny-task-sheet ny-job-sheet" onOpenChange={(open) => { if (!open) onClose() }} title={title} closeLabel={`Tutup ${title}`}
    dismissible={!confirming} returnFocus={returnFocus} eyebrow={<span className="ny-crumb" title={crumb}>{crumb}</span>} meta={meta} actions={actions}>
    <div className="ny-drawer-body">
      {compact
        ? <div className="ny-drawer-compact">{main}{rail && <div className="ny-job-rail-compact">{rail}</div>}</div>
        : <>{main}<aside className="ny-drawer-rail" aria-label="Ide dan target market">{rail}</aside></>}
    </div>
    {confirming && <ConfirmDialog title="Hapus cek ini?" description="Ide dan hasil sidangnya dihapus. Tindakan ini tidak bisa dibatalkan." tone="danger"
      confirmLabel="Hapus" busy={busy} error={error} onConfirm={() => void remove()} onCancel={() => { setConfirming(false); setError(undefined) }}>
      <p className="ny-confirm-quote">{title}</p>
    </ConfirmDialog>}
  </Dialog>
}
