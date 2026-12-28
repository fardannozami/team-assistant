import { Bookmark, BookmarkCheck, CircleCheck, CircleOff, ExternalLink, MessageSquareText, NotebookPen } from 'lucide-react'
import { useId } from 'react'
import { Avatar, Badge, Button, CARD_ICON, CONTROL_ICON, Skeleton, Tooltip } from '../../components/ny-ui/index.ts'
import { formatDateTime, formatRelative } from '../../format.ts'
import { CATEGORY_META, locationText, markedBy, monogram, monogramTone, type RadarJob } from './radar-model.ts'

export type MarkField = 'saved' | 'applied' | 'note'
type OnMark = (job: RadarJob, field: MarkField, value: boolean | string | null) => void

const MARKED_ICON = { applied: CircleCheck, saved: BookmarkCheck, note: NotebookPen } as const

/**
 * Tandai and Dilamar: two toggles (aria-pressed) whose label never changes, so nothing moves when they flip.
 * Only the pressed one spins while saving (`busy`), its sibling waits disabled; other openings stay usable.
 * Shared by the row and the detail sheet's header (there the label hides on a phone: `labelClassName`).
 */
export function MarkToggles({ job, busy, onMark, buttonClassName, labelClassName }: {
  job: RadarJob
  busy?: MarkField
  onMark: OnMark
  buttonClassName?: string
  labelClassName?: string
}) {
  const className = ['ny-radar-action', buttonClassName].filter(Boolean).join(' ')
  return <>
    <Button className={className} pressed={job.saved} loading={busy === 'saved'} loadingLabel="Menyimpan…" disabled={Boolean(busy) && busy !== 'saved'}
      icon={job.saved ? <BookmarkCheck {...CONTROL_ICON}/> : <Bookmark {...CONTROL_ICON}/>} onClick={() => onMark(job, 'saved', !job.saved)}
      aria-label={`Tandai ${job.title} untuk tim`}><span className={labelClassName}>Tandai</span></Button>
    <Button className={className} pressed={job.applied} loading={busy === 'applied'} loadingLabel="Menyimpan…" disabled={Boolean(busy) && busy !== 'applied'}
      icon={<CircleCheck {...CONTROL_ICON}/>} onClick={() => onMark(job, 'applied', !job.applied)}
      aria-label={`Catat ${job.title} sudah dilamar`}><span className={labelClassName}>Dilamar</span></Button>
  </>
}

/** "Ditandai oleh Raka Pratama · 2 jam yang lalu", with the icon of what was marked; nothing while unmarked. */
export function MarkedLine({ job }: { job: RadarJob }) {
  const who = markedBy(job)
  if (!who) return null
  const Icon = MARKED_ICON[who.kind]
  return <span className="ny-radar-marked">
    <Icon {...CARD_ICON}/>
    <span>{who.label} oleh <strong>{who.name}</strong>{job.markedAt && <> · <time dateTime={job.markedAt} title={formatDateTime(job.markedAt)}>{formatRelative(job.markedAt)}</time></>}</span>
  </span>
}

/** Everything the row shows, in words, for its open button (as JobCard does). */
function rowLabel(job: RadarJob): string {
  const who = markedBy(job)
  return [
    `${job.title}.`,
    `${job.company}, ${locationText(job.location)}.`,
    `${CATEGORY_META[job.category].label}.`,
    job.salary && `Gaji ${job.salary}.`,
    `Sumber ${job.sourceLabel}.`,
    job.postedAt && `Tayang ${formatRelative(job.postedAt)}.`,
    !job.isActive && 'Tidak aktif di sumber.',
    who && `${who.label} oleh ${who.name}.`,
    job.note && 'Ada catatan tim.',
    'Buka detail lowongan.',
  ].filter(Boolean).join(' ')
}

/**
 * One opening in Job Radar, a compact row in the language of Job Analyzer's JobCard: the company's monogram
 * (initials on a --ny-avatar tone; no external logo is ever loaded), the title (two lines), one meta line
 * (company · location · salary · source · posted) and, once marked, who marked it. Badges on the right: the
 * category, "Tidak aktif di sumber" for a marked opening its source dropped, and "Catatan" when the team left one.
 * The row body is one button that opens the detail sheet (summary, facts, team note); it gets focus back when
 * the sheet closes (`data-radar-id`). Beside it: Tandai, Dilamar and the outbound link (new tab, icon only,
 * Tooltip). Below 1024px the badges go under the meta line; below 768px the actions take a row of their own.
 */
export function RadarCard({ job, busy, error, onMark, onOpen }: {
  job: RadarJob
  busy?: MarkField
  error?: string
  onMark: OnMark
  onOpen: (job: RadarJob) => void
}) {
  const id = useId()
  const category = CATEGORY_META[job.category]
  return <article className="ny-radar-row" data-radar-id={job.id} data-inactive={!job.isActive || undefined} data-marked={job.saved || job.applied || undefined} aria-labelledby={`${id}-title`}>
    <button type="button" className="ny-radar-row-open" aria-label={rowLabel(job)} onClick={() => onOpen(job)}>
      <Avatar initials={monogram(job.company)} tone={monogramTone(job.company)} size="md" shape="square" className="ny-radar-monogram" aria-hidden="true"/>
      <span className="ny-radar-row-main" aria-hidden="true">
        <span id={`${id}-title`} className="ny-radar-row-title" title={job.title}>{job.title}</span>
        <span className="ny-radar-row-meta">
          <span className="ny-radar-row-company">{job.company}</span> · {locationText(job.location)}{job.salary && <> · {job.salary}</>} · {job.sourceLabel}
          {job.postedAt && <> · <time className="ny-radar-row-when" dateTime={job.postedAt} title={`Tayang ${formatDateTime(job.postedAt)}`}>{formatRelative(job.postedAt)}</time></>}
        </span>
        <MarkedLine job={job}/>
      </span>
      <span className="ny-radar-row-badges" aria-hidden="true">
        <Badge tone={category.tone}>{category.label}</Badge>
        {!job.isActive && <Badge tone="warning" icon={<CircleOff {...CARD_ICON}/>}>Tidak aktif di sumber</Badge>}
        {job.note && <Badge subtle icon={<MessageSquareText {...CARD_ICON}/>}>Catatan</Badge>}
      </span>
    </button>
    <div className="ny-radar-row-actions">
      <MarkToggles job={job} busy={busy} onMark={onMark}/>
      <Tooltip content={`Buka di ${job.sourceLabel}`}>
        <a className="ny-icon-btn ny-icon-btn--outline ny-radar-open" href={job.url} target="_blank" rel="noopener noreferrer" aria-label={`Buka lowongan ${job.title} di ${job.sourceLabel} (tab baru)`}>
          <ExternalLink {...CONTROL_ICON}/>
        </a>
      </Tooltip>
    </div>
    {error && <p className="ny-form-error ny-radar-error" role="alert">{error}</p>}
  </article>
}

/** Placeholder rows while the list loads, shaped like real ones (hidden from screen readers; the live region says "Memuat"). */
export function RadarCardSkeleton({ rows = 6 }: { rows?: number }) {
  return <div className="ny-radar-list" aria-hidden="true">
    {Array.from({ length: rows }, (_, at) => <div key={at} className="ny-radar-row ny-radar-row--skeleton">
      <span className="ny-radar-row-open">
        <Skeleton width="32px" height={32} className="ny-radar-monogram"/>
        <span className="ny-radar-row-main"><Skeleton width={`${72 - (at % 4) * 9}%`} height={14}/><Skeleton width="48%" height={10}/></span>
        <span className="ny-radar-row-badges"><Skeleton width="64px" height={20}/></span>
      </span>
      <span className="ny-radar-row-actions"><Skeleton shape="control"/><Skeleton shape="control"/><Skeleton shape="control"/></span>
    </div>)}
  </div>
}
