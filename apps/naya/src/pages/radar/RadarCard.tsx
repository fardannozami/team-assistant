import { Bookmark, BookmarkCheck, ChevronDown, CircleCheck, CircleOff, ExternalLink, Globe, Wallet } from 'lucide-react'
import { useId, useState } from 'react'
import { Avatar, Badge, Button, CARD_ICON, CONTROL_ICON, Skeleton } from '../../components/ny-ui/index.ts'
import { formatDateTime, formatRelative } from '../../format.ts'
import { CATEGORY_META, jobTypeLabel, locationText, monogram, monogramTone, NOTE_MAX, type RadarJob, type RadarSourceInfo } from './radar-model.ts'

export type MarkField = 'saved' | 'applied' | 'note'

/**
 * One opening in Job Radar. Head: the company's monogram (initials on a --ny-avatar tone; no external logo is
 * loaded), title, company · location, posted. Badges: category, source, type, salary, and "Tidak aktif di
 * sumber" for a marked opening its source dropped. Actions: Tandai and Dilamar are toggles (aria-pressed) whose
 * label never changes, so nothing moves when they flip; only the pressed one spins while saving (`busy`), its
 * sibling waits disabled, other cards stay usable. "Buka Lowongan" opens the source in a new tab. "Detail"
 * unfolds the plain-text summary and, for a marked opening, the team note.
 */
export function RadarCard({ job, source, busy, error, onMark }: {
  job: RadarJob
  source?: RadarSourceInfo
  busy?: MarkField
  error?: string
  onMark: (job: RadarJob, field: MarkField, value: boolean | string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const category = CATEGORY_META[job.category]
  const type = jobTypeLabel(job.jobType)
  const marked = job.saved || job.applied
  const who = job.applied ? 'Dilamar' : job.saved ? 'Ditandai' : 'Catatan'
  const titleId = `${id}-title`
  const detailId = `${id}-detail`

  return <article className="ny-radar-card" data-inactive={!job.isActive || undefined} data-marked={marked || undefined} aria-labelledby={titleId} data-radar-id={job.id}>
    <div className="ny-radar-card-head">
      <Avatar initials={monogram(job.company)} tone={monogramTone(job.company)} size="md" shape="square" className="ny-radar-monogram" aria-hidden="true"/>
      <div className="ny-radar-card-main">
        <h3 id={titleId} className="ny-radar-card-title" title={job.title}>{job.title}</h3>
        <p className="ny-radar-card-meta"><span className="ny-radar-card-company">{job.company}</span><span aria-hidden="true"> · </span><span>{locationText(job.location)}</span></p>
      </div>
      {job.postedAt && <time className="ny-radar-card-when" dateTime={job.postedAt} title={`Tayang ${formatDateTime(job.postedAt)}`}>{formatRelative(job.postedAt)}</time>}
    </div>

    <div className="ny-radar-card-badges">
      <Badge tone={category.tone}>{category.label}</Badge>
      <Badge icon={<Globe {...CARD_ICON}/>}><span className="ny-sr-only">Sumber </span>{job.sourceLabel}</Badge>
      {type && <Badge subtle>{type}</Badge>}
      {job.salary && <Badge tone="success" subtle icon={<Wallet {...CARD_ICON}/>}><span className="ny-sr-only">Gaji </span>{job.salary}</Badge>}
      {!job.isActive && <Badge tone="warning" icon={<CircleOff {...CARD_ICON}/>}>Tidak aktif di sumber</Badge>}
    </div>

    {job.tags.length > 0 && <ul className="ny-radar-tags" aria-label="Tag">
      {job.tags.slice(0, 5).map((tag) => <li key={tag} className="ny-radar-tag">{tag}</li>)}
    </ul>}

    {job.markedByName && (marked || job.note) && <p className="ny-radar-marked">
      {job.applied ? <CircleCheck {...CARD_ICON}/> : <BookmarkCheck {...CARD_ICON}/>}
      <span>{who} oleh <strong>{job.markedByName}</strong>{job.markedAt && <> · <time dateTime={job.markedAt} title={formatDateTime(job.markedAt)}>{formatRelative(job.markedAt)}</time></>}</span>
    </p>}

    <div className="ny-radar-card-actions">
      <Button className="ny-radar-action" pressed={job.saved} loading={busy === 'saved'} loadingLabel="Menyimpan…" disabled={Boolean(busy) && busy !== 'saved'}
        icon={job.saved ? <BookmarkCheck {...CONTROL_ICON}/> : <Bookmark {...CONTROL_ICON}/>} onClick={() => onMark(job, 'saved', !job.saved)}
        aria-label={job.saved ? `Lepas tanda ${job.title}` : `Tandai ${job.title} untuk tim`}>Tandai</Button>
      <Button className="ny-radar-action" pressed={job.applied} loading={busy === 'applied'} loadingLabel="Menyimpan…" disabled={Boolean(busy) && busy !== 'applied'}
        icon={<CircleCheck {...CONTROL_ICON}/>} onClick={() => onMark(job, 'applied', !job.applied)}
        aria-label={job.applied ? `Batalkan status dilamar ${job.title}` : `Catat ${job.title} sudah dilamar`}>Dilamar</Button>
      <a className="ny-btn ny-radar-open" href={job.url} target="_blank" rel="noopener noreferrer" aria-label={`Buka lowongan ${job.title} di ${job.sourceLabel} (tab baru)`}>
        <ExternalLink {...CONTROL_ICON}/><span>Buka Lowongan</span>
      </a>
      <Button variant="ghost" className="ny-radar-toggle" aria-expanded={open} aria-controls={detailId} onClick={() => setOpen((value) => !value)}
        icon={<ChevronDown {...CONTROL_ICON} className="ny-radar-chevron"/>}>Detail</Button>
    </div>
    {error && <p className="ny-form-error ny-radar-error" role="alert">{error}</p>}

    <div id={detailId} className="ny-radar-detail" hidden={!open}>
      {open && <>
        <section className="ny-radar-summary" aria-label="Ringkasan lowongan">
          <h4 className="ny-radar-detail-title">Ringkasan</h4>
          {job.summary ? <p className="ny-radar-summary-text">{job.summary}</p> : <p className="ny-radar-summary-empty">Sumber tidak menyertakan ringkasan. Buka lowongan untuk deskripsi lengkap.</p>}
          <p className="ny-radar-attribution">Sumber: {source ? <a href={source.homepage} target="_blank" rel="noopener noreferrer">{source.label}</a> : job.sourceLabel}</p>
        </section>
        {marked || job.note
          ? <NoteEditor key={job.note ?? ''} job={job} saving={busy === 'note'} disabled={Boolean(busy) && busy !== 'note'} onSave={(note) => onMark(job, 'note', note)}/>
          : <p className="ny-radar-note-hint">Tandai lowongan atau catat sebagai dilamar untuk menambah catatan tim.</p>}
      </>}
    </div>
  </article>
}

/** The team's note on a marked opening: saved on "Simpan catatan"; empty means no note. */
function NoteEditor({ job, saving, disabled, onSave }: { job: RadarJob; saving: boolean; disabled: boolean; onSave: (note: string | null) => void }) {
  const [draft, setDraft] = useState(job.note ?? '')
  const id = useId()
  const changed = draft.trim() !== (job.note ?? '')
  return <form className="ny-radar-note" onSubmit={(event) => { event.preventDefault(); if (changed) onSave(draft.trim() || null) }}>
    <label className="ny-radar-detail-title" htmlFor={id}>Catatan tim</label>
    <textarea id={id} className="ny-textarea ny-radar-note-input" value={draft} maxLength={NOTE_MAX} rows={3} disabled={saving}
      placeholder="Mis. sudah dilamar Raka lewat portofolio B, follow up 3 Januari." onChange={(event) => setDraft(event.target.value)} aria-describedby={`${id}-count`}/>
    <div className="ny-radar-note-foot">
      <span id={`${id}-count`} className="ny-radar-note-count ny-num">{draft.length}/{NOTE_MAX}</span>
      <Button type="submit" variant="primary" loading={saving} loadingLabel="Menyimpan catatan…" disabled={disabled || !changed}>Simpan catatan</Button>
    </div>
  </form>
}

/** Placeholder cards while the list loads (hidden from screen readers; the live region says "Memuat"). */
export function RadarCardSkeleton({ rows = 4 }: { rows?: number }) {
  return <div className="ny-radar-list" aria-hidden="true">
    {Array.from({ length: rows }, (_, at) => <div key={at} className="ny-radar-card ny-radar-card--skeleton">
      <div className="ny-radar-card-head">
        <Skeleton shape="control" width="32px"/>
        <div className="ny-radar-card-main"><Skeleton width={`${78 - at * 8}%`} height={14}/><Skeleton width="42%" height={10}/></div>
      </div>
      <div className="ny-radar-card-badges"><Skeleton width="52px" height={20}/><Skeleton width="84px" height={20}/><Skeleton width="64px" height={20}/></div>
      <div className="ny-radar-card-actions"><Skeleton shape="control" width="92px"/><Skeleton shape="control" width="96px"/><Skeleton shape="control" width="140px"/></div>
    </div>)}
  </div>
}
