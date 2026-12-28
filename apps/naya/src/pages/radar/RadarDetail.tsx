import { CircleDot, CircleOff, ExternalLink, Save } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Badge, Button, CARD_ICON, CONTROL_ICON, Dialog } from '../../components/ny-ui/index.ts'
import { COMPACT, useMediaQuery } from '../../design/use-media-query.ts'
import { formatDateTime, formatRelative } from '../../format.ts'
import { MarkedLine, MarkToggles, type MarkField } from './RadarCard.tsx'
import { CATEGORY_META, jobTypeLabel, locationText, NOTE_MAX, type RadarJob, type RadarSourceInfo } from './radar-model.ts'

// One opening (#/radar): the sheet of Job Analyzer's JobDetail, the same TaskDetailDrawer panel (Radix Dialog
// `variant="sheet"`, .ny-task-sheet.ny-job-sheet): min(1080px, 80vw) in two columns from 1024px, min(720px, 94vw)
// in one column on a tablet, full screen on a phone. Header: company · source, the title, category / type /
// "Tidak aktif di sumber", and Tandai / Dilamar (icon only on a phone). Left: the outbound link, the facts, the
// plain-text summary (never rendered as markup) and the tags. Right rail: the team note. A half-written note keeps
// a click outside from closing the sheet; Escape and the close button still close it. Focus goes back to the row.

/** The team's note on a marked opening: saved on "Simpan catatan"; empty means no note. */
function NoteEditor({ job, saving, disabled, onSave, onDirty }: {
  job: RadarJob
  saving: boolean
  disabled: boolean
  onSave: (note: string | null) => void
  onDirty: (dirty: boolean) => void
}) {
  const [draft, setDraft] = useState(job.note ?? '')
  const id = useId()
  const changed = draft.trim() !== (job.note ?? '')
  useEffect(() => {
    onDirty(changed)
    return () => onDirty(false)
  }, [changed, onDirty])
  return <form className="ny-radar-note" onSubmit={(event) => { event.preventDefault(); if (changed) onSave(draft.trim() || null) }}>
    <div className="ny-field">
      <div className="ny-label-row">
        <label className="ny-label" htmlFor={id}>Isi catatan</label>
        <span id={`${id}-count`} className="ny-hint ny-num">{draft.length.toLocaleString('id-ID')}/{NOTE_MAX.toLocaleString('id-ID')}</span>
      </div>
      <textarea id={id} className="ny-textarea ny-radar-note-input" value={draft} maxLength={NOTE_MAX} rows={5} readOnly={saving} data-locked={saving || undefined}
        placeholder="Mis. sudah dilamar Raka lewat portofolio B, follow up 3 Januari." onChange={(event) => setDraft(event.target.value)} aria-describedby={`${id}-count`}/>
    </div>
    <div className="ny-form-actions">
      <Button type="submit" variant="primary" icon={<Save {...CONTROL_ICON}/>} loading={saving} loadingLabel="Menyimpan catatan…" disabled={disabled || !changed}>Simpan catatan</Button>
    </div>
  </form>
}

export function RadarDetail({ job, source, busy, error, onMark, onClose, returnFocus }: {
  job: RadarJob
  source?: RadarSourceInfo
  busy?: MarkField
  error?: string
  onMark: (job: RadarJob, field: MarkField, value: boolean | string | null) => void
  onClose: () => void
  returnFocus?: () => HTMLElement | null | undefined
}) {
  const compact = useMediaQuery(COMPACT)
  const [dirty, setDirty] = useState(false)
  const id = useId()
  const category = CATEGORY_META[job.category]
  const type = jobTypeLabel(job.jobType)
  const crumb = `${job.company} · ${job.sourceLabel}`
  const notable = job.saved || job.applied || Boolean(job.note)

  const meta = <div className="ny-job-head-badges">
    <Badge tone={category.tone}>{category.label}</Badge>
    {type && <Badge>{type}</Badge>}
    {!job.isActive && <Badge tone="warning" icon={<CircleOff {...CARD_ICON}/>}>Tidak aktif di sumber</Badge>}
  </div>

  const facts: [string, string | null][] = [
    ['Perusahaan', job.company],
    ['Lokasi', locationText(job.location)],
    ['Gaji', job.salary],
    ['Jenis kerja', type],
    ['Sumber', job.sourceLabel],
    ['Tayang', job.postedAt ? `${formatDateTime(job.postedAt)} (${formatRelative(job.postedAt)})` : null],
  ]

  const main = <div className="ny-drawer-main ny-job-main">
    <a className="ny-content-link ny-job-url" href={job.url} target="_blank" rel="noopener noreferrer"><ExternalLink {...CARD_ICON}/>Buka lowongan di {job.sourceLabel}<span className="ny-sr-only"> (tab baru)</span></a>
    {error && <p className="ny-form-error" role="alert">{error}</p>}
    <dl className="ny-job-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd data-empty={value ? undefined : ''}>{value ?? 'tidak disebutkan'}</dd></div>)}</dl>
    <section className="ny-section" aria-labelledby={`${id}-summary`}>
      <h3 id={`${id}-summary`} className="ny-section-title">Ringkasan</h3>
      {job.summary ? <p className="ny-radar-summary">{job.summary}</p> : <p className="ny-hint">Sumber tidak menyertakan ringkasan. Buka lowongan untuk deskripsi lengkap.</p>}
      <p className="ny-hint">Sumber: {source ? <a className="ny-content-link" href={source.homepage} target="_blank" rel="noopener noreferrer">{source.label}<span className="ny-sr-only"> (tab baru)</span></a> : job.sourceLabel}</p>
    </section>
    {job.tags.length > 0 && <section className="ny-section" aria-labelledby={`${id}-tags`}>
      <h3 id={`${id}-tags`} className="ny-section-title">Tag</h3>
      <ul className="ny-radar-tags">{job.tags.map((tag) => <li key={tag}><Badge>{tag}</Badge></li>)}</ul>
    </section>}
  </div>

  const rail = <section className="ny-job-tracking" aria-labelledby={`${id}-note`}>
    <div className="ny-section-head">
      <h3 id={`${id}-note`} className="ny-section-title">Catatan tim</h3>
      {dirty && <Badge tone="warning" icon={<CircleDot {...CARD_ICON}/>}>Belum disimpan</Badge>}
    </div>
    <MarkedLine job={job}/>
    {notable
      ? <NoteEditor key={job.note ?? ''} job={job} saving={busy === 'note'} disabled={Boolean(busy) && busy !== 'note'} onSave={(note) => onMark(job, 'note', note)} onDirty={setDirty}/>
      : <p className="ny-hint">Tandai lowongan atau catat sebagai dilamar untuk menambah catatan tim. Penanda dan catatan dibagi ke seluruh tim.</p>}
  </section>

  return <Dialog variant="sheet" className="ny-task-sheet ny-job-sheet ny-radar-sheet" onOpenChange={(open) => { if (!open) onClose() }} title={job.title} closeLabel={`Tutup ${job.title}`}
    dismissible={!dirty} returnFocus={returnFocus} eyebrow={<span className="ny-crumb" title={crumb}>{crumb}</span>} meta={meta}
    actions={<MarkToggles job={job} busy={busy} onMark={onMark} buttonClassName="ny-job-head-action" labelClassName="ny-job-head-label"/>}>
    <div className="ny-drawer-body">
      {compact
        ? <div className="ny-drawer-compact">{main}<div className="ny-job-rail-compact">{rail}</div></div>
        : <>{main}<aside className="ny-drawer-rail" aria-label="Catatan tim">{rail}</aside></>}
    </div>
  </Dialog>
}
