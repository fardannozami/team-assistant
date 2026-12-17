import { CircleDot, CircleHelp, ExternalLink, ImageOff, Info, LoaderCircle, RefreshCw, RotateCcw, Save, Trash2, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { Accordion, Badge, Button, CARD_ICON, ConfirmDialog, CONTROL_ICON, CopyButton, Dialog, Input, Select, Skeleton, Tooltip } from '../../components/ny-ui/index.ts'
import { StatePanel } from '../../design/ny-ui.tsx'
import { COMPACT, useMediaQuery } from '../../design/use-media-query.ts'
import { formatDateTime } from '../../format.ts'
import { Markdown } from '../../markdown.tsx'
import { usePolling } from '../../polling.ts'
import { describeFailure } from '../../request-state.ts'
import { useDraft } from '../board/detail/draft-context.ts'
import { DraftGuard } from '../board/detail/draft-guard.tsx'
import { send } from '../videos/video-model.ts'
import { canReanalyze, REANALYZE_BLOCKED, sentDatePatch } from './job-input.ts'
import { CUSTOM_FORMAT, DECISION_META, FIELD_GROUPS, fieldValue, FORMAT_LABEL, isKnownFormat, JOB_STATUS_META, PROPOSAL_STATUS_LABEL, proposalStatusLabel, scoreBand, SECTION_COPY } from './job-labels.ts'
import { FORMATS, PROPOSAL_STATUSES, type Job, type JobSummary, type ProposalStatus, type Section } from './job-model.ts'
import { jobTitle } from './job-page-model.ts'

// One analysis (Fase 5C, §5.4 + R-F5 (3)): a wide panel sliding in from the right, Jira style, the same sheet as
// the TaskDetailDrawer (Radix Dialog `variant="sheet"`: min(1080px, 80vw) from 1024px in two columns, min(720px,
// 94vw) in one column on a tablet, full screen on a phone). Left: the score per criterion, red flags, questions
// for the client, the full analysis, the job data and screenshots. Right rail: the proposal tracking form.
// A DraftGuard keeps unsaved tracking changes: a click outside is ignored, and Escape or the close button ask
// first. Focus goes back to the card that opened the sheet.

const NO_FORMAT = 'none'
const TEXT_MAX = 10_000

/** The screenshot needs the sign-in header, so it is fetched as a blob; a failure says so and can be retried. */
function Screenshot({ id, section }: { id: string; section: Section }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; url: string } | { status: 'failed'; message: string }>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const title = SECTION_COPY[section]?.title ?? section
  useEffect(() => {
    let objectUrl: string | undefined
    let cancelled = false
    setState({ status: 'loading' })
    void apiFetch(`/api/jobs/${id}/images/${section}`).then(async (response) => {
      if (cancelled) return
      if (!response.ok) {
        const data = await response.json().catch(() => undefined) as { error?: string } | undefined
        if (!cancelled) setState({ status: 'failed', message: describeFailure(response.status, data?.error) })
        return
      }
      objectUrl = URL.createObjectURL(await response.blob())
      if (cancelled) URL.revokeObjectURL(objectUrl)
      else setState({ status: 'ready', url: objectUrl })
    }).catch(() => { if (!cancelled) setState({ status: 'failed', message: describeFailure(undefined) }) })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id, section, attempt])
  return <figure className="ny-job-shot" data-status={state.status}>
    {state.status === 'loading' && <Skeleton width="100%" height={120}/>}
    {state.status === 'ready' && <a href={state.url} target="_blank" rel="noopener" className="ny-job-shot-link">
      <img src={state.url} alt={`Screenshot ${title}`} onError={() => setState({ status: 'failed', message: 'Berkas gambar rusak atau formatnya tidak didukung browser.' })}/>
      <span className="ny-sr-only"> (buka ukuran penuh di tab baru)</span>
    </a>}
    {state.status === 'failed' && <div className="ny-job-shot-error" role="alert">
      <ImageOff {...CONTROL_ICON}/>
      <p><strong>Screenshot {title} gagal dimuat.</strong> {state.message}</p>
      <Button icon={<RefreshCw {...CONTROL_ICON}/>} onClick={() => setAttempt((value) => value + 1)}>Coba lagi</Button>
    </div>}
    <figcaption>{title}</figcaption>
  </figure>
}

/** The tracking form as the API last returned it. */
function trackingOf(job: Job) {
  const custom = Boolean(job.proposalFormat) && !isKnownFormat(job.proposalFormat)
  return {
    status: job.proposalStatus,
    format: custom ? CUSTOM_FORMAT : (job.proposalFormat ?? NO_FORMAT),
    custom: custom ? job.proposalFormat! : '',
    sentDate: job.sentDate ?? '',
    tag: job.tag ?? '',
    text: job.proposalText ?? '',
  }
}

/** The proposal the PM actually sent: text, status, format, date, tag, saved with PUT /api/jobs/:id (values as the API keeps them). */
function Tracking({ job, onSaved }: { job: Job; onSaved: () => void }) {
  const initial = trackingOf(job)
  const [saved, setSaved] = useState(initial)
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((key) => form[key] !== saved[key])
  // After a save the record is read again: what the API filled in (today's date for a status other than Draft
  // without one) comes into the form, so the next save does not send the old, empty date back. Never over
  // changes that are not saved yet.
  const serverKey = JSON.stringify(initial)
  const [syncedKey, setSyncedKey] = useState(serverKey)
  if (serverKey !== syncedKey && !dirty && !busy) {
    setSyncedKey(serverKey)
    setSaved(initial)
    setForm(initial)
  }
  useDraft('tracking', dirty)
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => { setForm((current) => ({ ...current, [key]: value })); setMessage(undefined) }

  const save = async () => {
    setBusy(true)
    setMessage(undefined)
    const result = await send('PUT', `/api/jobs/${job.id}`, {
      proposalStatus: form.status,
      proposalFormat: form.format === CUSTOM_FORMAT ? (form.custom.trim() || CUSTOM_FORMAT) : (form.format === NO_FORMAT ? null : form.format),
      proposalText: form.text.trim() || null,
      ...sentDatePatch(form.sentDate, saved.sentDate),
      tag: form.tag.trim() || null,
    })
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    setSaved(form)
    setMessage({ ok: true, text: 'Tracking proposal tersimpan.' })
    onSaved()
  }

  return <section className="ny-job-tracking" aria-labelledby="ny-job-tracking-title">
    <div className="ny-section-head">
      <h3 id="ny-job-tracking-title" className="ny-section-title">Tracking proposal</h3>
      {dirty && <Badge tone="warning" icon={<CircleDot {...CARD_ICON}/>} className="ny-job-unsaved-badge">Belum disimpan</Badge>}
    </div>
    <div className="ny-field">
      <div className="ny-label-row">
        <label className="ny-label" htmlFor="ny-job-proposal-text">Teks proposal</label>
        <span className="ny-hint ny-num" aria-hidden="true">{form.text.length.toLocaleString('id-ID')}/{TEXT_MAX.toLocaleString('id-ID')}</span>
      </div>
      <textarea id="ny-job-proposal-text" className="ny-textarea ny-job-proposal" rows={10} maxLength={TEXT_MAX} value={form.text} onChange={(event) => set('text', event.target.value)}
        placeholder="Teks proposal yang benar-benar dikirim ke klien"/>
      {form.text.trim() && <div className="ny-button-row"><CopyButton text={form.text} label="Salin proposal"/></div>}
    </div>
    <div className="ny-field">
      <span className="ny-label" aria-hidden="true">Status proposal</span>
      <Select className="ny-field-select" label="Status proposal" value={form.status} onValueChange={(value) => set('status', value as ProposalStatus)}
        options={PROPOSAL_STATUSES.map((status) => ({ value: status, label: PROPOSAL_STATUS_LABEL[status] }))}/>
    </div>
    <div className="ny-field">
      <span className="ny-label" aria-hidden="true">Format proposal</span>
      <Select className="ny-field-select" label="Format proposal" value={form.format} onValueChange={(value) => set('format', value)}
        options={[{ value: NO_FORMAT, label: 'Belum dipilih' }, ...FORMATS.map((format) => ({ value: format, label: FORMAT_LABEL[format] })), { value: CUSTOM_FORMAT, label: 'Format kustom' }]}/>
    </div>
    {form.format === CUSTOM_FORMAT && <div className="ny-field">
      <label className="ny-label" htmlFor="ny-job-custom-format">Nama format kustom</label>
      <Input id="ny-job-custom-format" type="text" maxLength={100} value={form.custom} onChange={(event) => set('custom', event.target.value)}/>
    </div>}
    <div className="ny-job-tracking-pair">
      <div className="ny-field">
        <label className="ny-label" htmlFor="ny-job-sent-date">Tanggal kirim</label>
        <Input id="ny-job-sent-date" type="date" value={form.sentDate} onChange={(event) => set('sentDate', event.target.value)}/>
      </div>
      <div className="ny-field">
        <label className="ny-label" htmlFor="ny-job-tag">Tag</label>
        <Input id="ny-job-tag" type="text" maxLength={60} value={form.tag} onChange={(event) => set('tag', event.target.value)} placeholder="mis. boosted, invite"/>
      </div>
    </div>
    <p className="ny-hint">Status selain Draf tanpa tanggal kirim memakai tanggal hari ini.</p>
    {message && <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    <div className="ny-form-actions">
      <Button variant="primary" disabled={busy || !dirty} aria-busy={busy || undefined} onClick={save} icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Save {...CONTROL_ICON}/>}>
        {busy ? 'Menyimpan…' : 'Simpan tracking'}
      </Button>
    </div>
  </section>
}

function DetailSkeleton() {
  return <div className="ny-drawer-main" aria-hidden="true">
    <Skeleton width="40%" height={14}/>
    {[0, 1, 2, 3].map((at) => <span key={at} className="ny-job-skeleton-row"><Skeleton width={`${70 - at * 8}%`} height={12}/><Skeleton width="100%" height={6}/></span>)}
    <Skeleton width="100%" height={140}/>
  </div>
}

type Pending = 'retry' | 'delete' | 'discard'

export function JobDetail({ id, summary, onClose, onChanged, returnFocus }: {
  id: string
  /** The row from the list, for the title and badges until the full record has loaded. */
  summary?: JobSummary
  onClose: () => void
  onChanged: () => void
  returnFocus?: () => HTMLElement | null | undefined
}) {
  const compact = useMediaQuery(COMPACT)
  const [pollMs, setPollMs] = useState(5_000)
  const request = usePolling<Job>(`/api/jobs/${id}`, pollMs)
  const job = request.status === 'ready' ? request.data : undefined
  const settled = job?.status === 'done' || job?.status === 'failed'
  // Polled while Claude works; a finished run changes the list too (score, decision).
  const changed = useRef(onChanged)
  useEffect(() => { changed.current = onChanged })
  useEffect(() => {
    setPollMs(settled ? 0 : 5_000)
    if (settled) changed.current()
  }, [settled])
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState<Pending>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const onDirty = useCallback((value: boolean) => setDirty(value), [])

  const retry = async () => {
    setBusy(true)
    setError(undefined)
    const result = await apiPost(`/api/jobs/${id}/retry`)
    setBusy(false)
    if (!result.ok) return setError(result.message)
    setPending(undefined)
    setPollMs(5_000)
    request.refresh()
    onChanged()
  }
  const remove = async () => {
    setBusy(true)
    setError(undefined)
    try {
      const response = await apiFetch(`/api/jobs/${id}`, { method: 'DELETE' })
      const data = await response.json().catch(() => undefined) as { error?: string } | undefined
      if (!response.ok) return setError(describeFailure(response.status, data?.error))
      setPending(undefined)
      onChanged()
      onClose()
    } catch {
      setError(describeFailure(undefined))
    } finally {
      setBusy(false)
    }
  }
  // Re-analysis replaces a proposal draft, so it asks first (the old window.confirm, now a ConfirmDialog).
  const askRetry = () => { setError(undefined); if (job?.proposalStatus === 'Draft' && job.proposalText) setPending('retry'); else void retry() }
  // An imported record with nothing to read again gets a 409 from the API: the button says why instead.
  const reanalyzable = !job || canReanalyze(job)
  const askClose = () => { if (dirty) setPending('discard'); else onClose() }

  const title = job?.title || job?.fields.title || (summary ? jobTitle(summary) : 'Analisis lowongan')
  const base = job ?? summary
  const band = base?.score != null ? scoreBand(base.score) : undefined
  const decision = base?.decision ? DECISION_META[base.decision] : undefined
  const run = base && base.status !== 'done' ? JOB_STATUS_META[base.status] : undefined
  const crumb = base ? [base.platform, base.createdBy ?? 'Tanpa nama', formatDateTime(base.createdAt)].join(' · ') : 'Job Analyzer'

  const meta = base && <div className="ny-job-head-badges">
    {run && <Badge tone={run.tone} icon={base.status === 'running' ? <LoaderCircle {...CARD_ICON} className="ny-spin"/> : undefined}>{run.label}</Badge>}
    {band && <Badge tone={band.tone}><span className="ny-num">{base.score}/100</span> · {band.label}</Badge>}
    {decision && <Badge tone={decision.tone}>{decision.label}</Badge>}
    {base.winChance && <Badge tone="info">Peluang {base.winChance}</Badge>}
    <Badge>{proposalStatusLabel(base.proposalStatus)}</Badge>
  </div>
  const actions = job && <>
    {settled && (reanalyzable
      ? <Button className="ny-job-head-action" aria-label="Analisis ulang" icon={<RotateCcw {...CONTROL_ICON}/>} disabled={busy} onClick={askRetry}><span className="ny-job-head-label">Analisis ulang</span></Button>
      : <Tooltip content={REANALYZE_BLOCKED}>
        <Button className="ny-job-head-action" aria-label="Analisis ulang" aria-disabled="true" aria-describedby="ny-job-retry-blocked" icon={<RotateCcw {...CONTROL_ICON}/>}><span className="ny-job-head-label">Analisis ulang</span></Button>
      </Tooltip>)}
    {settled && !reanalyzable && <span id="ny-job-retry-blocked" className="ny-sr-only">{REANALYZE_BLOCKED}</span>}
    {job.status !== 'running' && <Button variant="danger" className="ny-job-head-action" aria-label="Hapus analisis" icon={<Trash2 {...CONTROL_ICON}/>} disabled={busy} onClick={() => { setError(undefined); setPending('delete') }}><span className="ny-job-head-label">Hapus</span></Button>}
  </>

  let main
  if (!job && request.status === 'failed') {
    main = <div className="ny-drawer-main"><StatePanel title="Analisis belum bisa dimuat" tone="danger" alert
      action={<Button onClick={request.refresh} disabled={request.refreshing} icon={<RefreshCw {...CONTROL_ICON} className={request.refreshing ? 'ny-spin' : undefined}/>}>Coba lagi</Button>}>
      {request.message || 'API daily tidak bisa dihubungi.'}
    </StatePanel></div>
  } else if (!job) {
    main = <><p className="ny-sr-only" role="status">Memuat analisis…</p><DetailSkeleton/></>
  } else {
    const result = job.result
    const known = FIELD_GROUPS.flatMap((group) => group.fields).filter((field) => field.key !== 'title' && field.key !== 'desc')
    main = <div className="ny-drawer-main ny-job-main">
      {job.jobUrl && <a className="ny-content-link ny-job-url" href={job.jobUrl} target="_blank" rel="noopener noreferrer"><ExternalLink {...CARD_ICON}/>Buka lowongan<span className="ny-sr-only"> (tab baru)</span></a>}
      {job.status === 'queued' && <p className="ny-banner" role="status"><Info {...CONTROL_ICON}/><span>Menunggu giliran. job-worker mengecek antrean tiap menit.</span></p>}
      {job.status === 'running' && <p className="ny-banner" role="status"><LoaderCircle {...CONTROL_ICON} className="ny-spin"/><span>Claude Code sedang membaca dan menilai lowongan sejak {formatDateTime(job.startedAt ?? undefined)}. Biasanya 1–3 menit.</span></p>}
      {job.status === 'failed' && job.error && <p className="ny-banner" data-tone="danger" role="alert"><TriangleAlert {...CONTROL_ICON}/><span>{job.error}</span></p>}
      {error && !pending && <p className="ny-form-error" role="alert">{error}</p>}
      {result?.sourceNote && <div className="ny-note"><Info {...CARD_ICON}/><p>{result.sourceNote}</p></div>}

      {result && result.criteria.length > 0 && <section className="ny-section" aria-labelledby="ny-job-criteria-title">
        <h3 id="ny-job-criteria-title" className="ny-section-title">Skor per kriteria</h3>
        <ul className="ny-bars ny-job-criteria">{result.criteria.map((item) => <li key={item.name} className="ny-bar-row">
          <span className="ny-bar-label">{item.name}</span>
          <span className="ny-bar-value ny-num">{item.score}/{item.max}</span>
          <span className="ny-bar-track" aria-hidden="true"><span className="ny-bar-fill" style={{ width: `${item.max ? Math.round((item.score / item.max) * 100) : 0}%` }}/></span>
          {item.reason && <span className="ny-bar-note">{item.reason}</span>}
        </li>)}</ul>
      </section>}

      {result && result.redFlags.length > 0 && <section className="ny-section" aria-labelledby="ny-job-flags-title">
        <h3 id="ny-job-flags-title" className="ny-section-title">Tanda bahaya</h3>
        <ul className="ny-job-points" data-tone="danger">{result.redFlags.map((flag) => <li key={flag}><TriangleAlert {...CARD_ICON}/><span>{flag}</span></li>)}</ul>
      </section>}
      {result && result.questions.length > 0 && <section className="ny-section" aria-labelledby="ny-job-questions-title">
        <h3 id="ny-job-questions-title" className="ny-section-title">Tanyakan ke klien</h3>
        <ul className="ny-job-points">{result.questions.map((question) => <li key={question}><CircleHelp {...CARD_ICON}/><span>{question}</span></li>)}</ul>
      </section>}

      {job.analysis && <section className="ny-section" aria-labelledby="ny-job-analysis-title">
        <div className="ny-content-block-head">
          <h3 id="ny-job-analysis-title" className="ny-section-title">Analisis lengkap</h3>
          <div className="ny-content-actions"><CopyButton text={job.analysis} label="Salin analisis"/></div>
        </div>
        <div className="ny-job-analysis"><Markdown text={job.analysis} className="ny-prose"/></div>
      </section>}

      <Accordion title="Data lowongan" className="ny-job-accordion">
        <div className="ny-job-data">
          <dl className="ny-job-facts">{known.map((field) => {
            const value = fieldValue(field.key, job.fields[field.key])
            return <div key={field.key}><dt>{field.label}</dt><dd data-empty={value ? undefined : ''}>{value ?? 'tidak diketahui'}</dd></div>
          })}</dl>
          {job.fields.desc && <div className="ny-job-desc"><h4 className="ny-subtitle">Deskripsi lowongan</h4><p>{job.fields.desc}</p></div>}
          {job.extra && <div className="ny-job-desc"><h4 className="ny-subtitle">Informasi tambahan</h4><p>{job.extra}</p></div>}
        </div>
      </Accordion>
      {job.imageSections.length > 0 && <Accordion title={`Screenshot (${job.imageSections.length})`} className="ny-job-accordion">
        <div className="ny-job-shots">{job.imageSections.map((section) => <Screenshot key={section} id={job.id} section={section}/>)}</div>
      </Accordion>}
    </div>
  }

  const rail = job && (job.status === 'done' || job.proposalText
    ? <Tracking key={`${job.id}-${job.finishedAt ?? ''}`} job={job} onSaved={() => { request.refresh(); onChanged() }}/>
    : <section className="ny-job-tracking" aria-labelledby="ny-job-tracking-title">
      <h3 id="ny-job-tracking-title" className="ny-section-title">Tracking proposal</h3>
      <p className="ny-hint">Tersedia setelah analisis selesai: status, format, tanggal kirim, dan teks proposal yang dikirim.</p>
    </section>)

  return <Dialog variant="sheet" className="ny-task-sheet ny-job-sheet" onOpenChange={(open) => { if (!open) askClose() }} title={title} closeLabel={`Tutup ${title}`}
    dismissible={!dirty && !pending} returnFocus={returnFocus}
    eyebrow={<span className="ny-crumb" title={crumb}>{crumb}</span>} meta={meta} actions={actions}>
    <DraftGuard key={id} onChange={onDirty}>
      <div className="ny-drawer-body">
        {compact
          ? <div className="ny-drawer-compact">{main}{rail && <div className="ny-job-rail-compact">{rail}</div>}</div>
          : <>{main}<aside className="ny-drawer-rail" aria-label="Tracking proposal">{rail}</aside></>}
      </div>
    </DraftGuard>
    {pending === 'retry' && <ConfirmDialog title="Analisis ulang lowongan ini?" description="Analisis ulang mengganti draf proposal dengan yang baru. Lanjutkan?"
      confirmLabel="Analisis ulang" busy={busy} error={error} onConfirm={() => void retry()} onCancel={() => { setPending(undefined); setError(undefined) }}/>}
    {pending === 'delete' && <ConfirmDialog title="Hapus analisis dan proposal ini?" description="Tindakan ini tidak bisa dibatalkan." tone="danger"
      confirmLabel="Hapus" busy={busy} error={error} onConfirm={() => void remove()} onCancel={() => { setPending(undefined); setError(undefined) }}>
      <p className="ny-confirm-quote">{title}</p>
    </ConfirmDialog>}
    {pending === 'discard' && <ConfirmDialog title="Buang perubahan tracking?" description="Perubahan tracking proposal belum disimpan. Tutup panel dan buang perubahan itu?" tone="danger"
      confirmLabel="Buang & tutup" cancelLabel="Kembali ke form" onConfirm={() => { setPending(undefined); onClose() }} onCancel={() => setPending(undefined)}/>}
  </Dialog>
}
