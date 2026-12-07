import { useEffect, useRef, useState } from 'react'
import { apiPost } from '../../access.ts'
import { apiFetch } from '../../api.ts'
import { formatDateTime } from '../../format.ts'
import { Markdown } from '../../markdown.tsx'
import { usePolling } from '../../polling.ts'
import { describeFailure } from '../../request-state.ts'
import { Dialog, LoadingState } from '../../ui.tsx'
import { send } from '../videos/video-model.ts'
import { category, DECISION_TONE, FORMATS, PROPOSAL_STATUSES, SECTIONS, STATUS, type Job, type JobFields, type ProposalStatus } from './job-model.ts'

// One analysis: the score per criterion, the decision and why, the proposal draft, and the record
// the PM keeps of what they sent (status, format, date, tag).

const FIELD_SUMMARY: [keyof JobFields, string][] = [
  ['budgetType', 'Tipe budget'], ['budget', 'Budget'], ['duration', 'Durasi'], ['level', 'Level'], ['payVerified', 'Payment verified'],
  ['spent', 'Total spent'], ['hireRate', 'Hire rate'], ['rating', 'Rating klien'], ['posted', 'Jobs posted'], ['location', 'Lokasi'],
  ['proposals', 'Proposal'], ['interviewing', 'Interviewing'], ['invites', 'Invites'], ['lastViewed', 'Last viewed'], ['postedAgo', 'Diposting'],
]

function Copy({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState<boolean>()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
    setTimeout(() => setCopied(undefined), 2500)
  }
  return <button type="button" className="secondary-button" onClick={copy}>{copied === true ? 'Tersalin ✓' : copied === false ? 'Gagal menyalin; salin manual' : label}</button>
}

/** The screenshot needs the sign-in header, so it is fetched as a blob. */
function Screenshot({ id, section }: { id: string; section: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let objectUrl: string | undefined
    let cancelled = false
    void apiFetch(`/api/jobs/${id}/images/${section}`).then(async (response) => {
      if (!response.ok || cancelled) return
      objectUrl = URL.createObjectURL(await response.blob())
      if (cancelled) URL.revokeObjectURL(objectUrl)
      else setUrl(objectUrl)
    }).catch(() => undefined)
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id, section])
  const title = SECTIONS.find((item) => item.id === section)?.title ?? section
  return url ? <a href={url} target="_blank" rel="noopener" className="job-shot"><img src={url} alt={`Screenshot ${title}`}/><small>{title}</small></a> : null
}

function Tracking({ job, onSaved }: { job: Job; onSaved: () => void }) {
  const customFormat = job.proposalFormat && !(FORMATS as readonly string[]).includes(job.proposalFormat)
  const [status, setStatus] = useState<ProposalStatus>(job.proposalStatus)
  const [format, setFormat] = useState(customFormat ? 'Custom' : (job.proposalFormat ?? ''))
  const [custom, setCustom] = useState(customFormat ? job.proposalFormat! : '')
  const [sentDate, setSentDate] = useState(job.sentDate ?? '')
  const [tag, setTag] = useState(job.tag ?? '')
  const [text, setText] = useState(job.proposalText ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  const save = async () => {
    setBusy(true)
    setMessage(undefined)
    const result = await send('PUT', `/api/jobs/${job.id}`, {
      proposalStatus: status,
      proposalFormat: format === 'Custom' ? (custom.trim() || 'Custom') : (format || null),
      proposalText: text.trim() || null,
      sentDate: sentDate || null,
      tag: tag.trim() || null,
    })
    setBusy(false)
    setMessage(result.ok ? { ok: true, text: 'Tersimpan.' } : { ok: false, text: result.message })
    if (result.ok) onSaved()
  }

  return <section className="job-tracking" aria-labelledby="job-tracking-title">
    <h3 id="job-tracking-title">Proposal yang dipakai</h3>
    <textarea aria-label="Teks proposal yang digunakan" maxLength={10000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Teks proposal yang benar-benar dikirim ke klien"/>
    {text.trim() && <div><Copy text={text} label="Salin proposal"/></div>}
    <div className="job-fields">
      <label className="job-field">Status<select className="search-input" value={status} onChange={(event) => setStatus(event.target.value as ProposalStatus)}>{PROPOSAL_STATUSES.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="job-field">Format/template<select className="search-input" value={format} onChange={(event) => setFormat(event.target.value)}><option value="">Belum dipilih</option>{FORMATS.map((item) => <option key={item}>{item}</option>)}<option value="Custom">Custom</option></select></label>
      {format === 'Custom' && <label className="job-field">Nama format custom<input type="text" className="search-input" maxLength={100} value={custom} onChange={(event) => setCustom(event.target.value)}/></label>}
      <label className="job-field">Tanggal kirim<input type="date" className="search-input" value={sentDate} onChange={(event) => setSentDate(event.target.value)}/></label>
      <label className="job-field">Tag<input type="text" className="search-input" maxLength={60} value={tag} onChange={(event) => setTag(event.target.value)} placeholder="mis. boosted, invite"/></label>
    </div>
    <p className="small-note muted">Status selain Draft tanpa tanggal kirim memakai tanggal hari ini.</p>
    <div className="job-actions"><button type="button" className="primary-button" disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan status & proposal'}</button></div>
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}

export function JobDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const retry = async () => {
    if (job?.proposalStatus === 'Draft' && job.proposalText && !window.confirm('Analisis ulang mengganti draf proposal dengan yang baru. Lanjutkan?')) return
    setBusy(true)
    setError(undefined)
    const result = await apiPost(`/api/jobs/${id}/retry`)
    setBusy(false)
    if (!result.ok) return setError(result.message)
    setPollMs(5_000)
    request.refresh()
    onChanged()
  }
  const remove = async () => {
    if (!window.confirm('Hapus analisis dan proposal ini?')) return
    setBusy(true)
    try {
      const response = await apiFetch(`/api/jobs/${id}`, { method: 'DELETE' })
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

  const title = job?.title || job?.fields.title || 'Analisis lowongan'
  const band = job?.score != null ? category(job.score) : undefined
  return <Dialog labelledBy="job-detail-title" onClose={onClose} closeLabel={`Tutup ${title}`} className="task-detail job-detail">
    {request.status === 'pending' && <LoadingState message="Memuat analisis…"/>}
    {request.status === 'failed' && <p className="form-error" role="alert">{request.message}</p>}
    {job && <>
      <p className="eyebrow">{job.platform.toUpperCase()} · {(job.createdBy ?? 'TANPA NAMA').toUpperCase()} · {formatDateTime(job.createdAt)}</p>
      <h2 id="job-detail-title">{title}</h2>
      <div className="review-actions job-badges">
        <span className={`badge ${STATUS[job.status].tone}`}>{STATUS[job.status].label}</span>
        {band && <span className={`badge ${band.tone}`}>{job.score}/100 · {band.label}</span>}
        {job.decision && <span className={`badge ${DECISION_TONE[job.decision]}`}>{job.decision}</span>}
        {job.winChance && <span className="badge info">Peluang {job.winChance}</span>}
        <span className="badge muted">{job.proposalStatus}</span>
      </div>
      {job.jobUrl && <p><a href={job.jobUrl} target="_blank" rel="noopener noreferrer">Buka lowongan ↗</a></p>}
      {job.status === 'queued' && <p className="muted">Menunggu giliran. job-worker mengecek antrean tiap menit.</p>}
      {job.status === 'running' && <p className="muted">Claude Code sedang membaca dan menilai lowongan sejak {formatDateTime(job.startedAt ?? undefined)}. Biasanya 1–3 menit.</p>}
      {job.status === 'failed' && job.error && <p className="form-error">{job.error}</p>}
      {job.result?.sourceNote && <p className="small-note muted">{job.result.sourceNote}</p>}

      {job.result && job.result.criteria.length > 0 && <section aria-label="Skor per kriteria">
        <h3>Skor per kriteria</h3>
        <div className="job-criteria">{job.result.criteria.map((item) => <div key={item.name} className="job-criterion">
          <span>{item.name} <b>{item.score}/{item.max}</b></span>
          <div className="job-bar"><span style={{ width: `${Math.round((item.score / item.max) * 100)}%` }}/></div>
          {item.reason && <small>{item.reason}</small>}
        </div>)}</div>
      </section>}
      {job.result && job.result.redFlags.length > 0 && <section><h3>Red flags</h3><ul>{job.result.redFlags.map((flag) => <li key={flag}>{flag}</li>)}</ul></section>}
      {job.result && job.result.questions.length > 0 && <section><h3>Tanyakan ke klien</h3><ul>{job.result.questions.map((question) => <li key={question}>{question}</li>)}</ul></section>}
      {job.analysis && <details className="job-details" open><summary>Analisis lengkap</summary><Markdown text={job.analysis}/>
        <div><Copy text={job.analysis} label="Salin analisis"/></div></details>}

      <details className="job-details">
        <summary>Data lowongan</summary>
        <dl className="job-facts">{FIELD_SUMMARY.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{job.fields[key] || 'tidak diketahui'}</dd></div>)}</dl>
        {job.fields.desc && <p className="job-desc">{job.fields.desc}</p>}
        {job.extra && <p className="muted">Informasi tambahan: {job.extra}</p>}
        {job.imageSections.length > 0 && <div className="job-shots">{job.imageSections.map((section) => <Screenshot key={section} id={job.id} section={section}/>)}</div>}
      </details>

      {(job.status === 'done' || job.proposalText) && <Tracking key={`${job.id}-${job.finishedAt ?? ''}`} job={job} onSaved={() => { request.refresh(); onChanged() }}/>}

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="job-actions">
        {settled && <button type="button" className="secondary-button" disabled={busy} onClick={retry}>Analisis ulang</button>}
        {job.status !== 'running' && <button type="button" className="secondary-button bad" disabled={busy} onClick={remove}>Hapus</button>}
      </div>
    </>}
  </Dialog>
}
