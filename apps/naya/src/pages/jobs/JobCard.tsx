import { ChevronRight, LoaderCircle, TriangleAlert } from 'lucide-react'
import { Badge, CARD_ICON, Skeleton } from '../../components/ny-ui/index.ts'
import { formatDateTime, formatRelative } from '../../format.ts'
import { DECISION_META, formatLabel, JOB_STATUS_META, proposalStatusLabel, scoreBand } from './job-labels.ts'
import type { JobSummary } from './job-model.ts'
import { jobTitle } from './job-page-model.ts'

/**
 * One analysis in a list ("Analisis terbaru" and the proposal list): a single button, so the whole row opens
 * JobDetail and gets focus back when it closes (`data-job-id`). Title (2 lines, full text in `title`), one short
 * meta line (platform · proposal status · when), badges on the right: the run while it is not done, the decision
 * and the score band. Everything the row shows is also in its accessible name.
 */
export function JobCard({ job, onOpen }: { job: JobSummary; onOpen: (id: string) => void }) {
  const title = jobTitle(job)
  const band = job.score !== null ? scoreBand(job.score) : undefined
  const run = job.status !== 'done' ? JOB_STATUS_META[job.status] : undefined
  const decision = job.decision ? DECISION_META[job.decision] : undefined
  const meta = [job.platform, proposalStatusLabel(job.proposalStatus), job.proposalFormat && formatLabel(job.proposalFormat), job.tag].filter(Boolean).join(' · ')
  const label = [
    `${title}.`,
    run && `Analisis ${run.label.toLowerCase()}.`,
    decision && `Keputusan ${decision.label}.`,
    band && `Skor ${job.score} dari 100, ${band.label}.`,
    `${meta}.`,
    job.createdBy && `Dianalisis oleh ${job.createdBy}, ${formatRelative(job.createdAt)}.`,
    'Buka detail analisis.',
  ].filter(Boolean).join(' ')

  return <button type="button" className="ny-job-card" data-job-id={job.id} data-status={job.status} aria-label={label} onClick={() => onOpen(job.id)}>
    <span className="ny-job-card-main">
      <span className="ny-job-card-title" title={title}>{title}</span>
      <span className="ny-job-card-meta">
        <span className="ny-job-card-meta-text">{meta}</span>
        <span className="ny-job-card-when" title={`${job.createdBy ? `${job.createdBy} · ` : ''}${formatDateTime(job.createdAt)}`}>{formatRelative(job.createdAt)}</span>
      </span>
      {job.status === 'failed' && job.error && <span className="ny-job-card-error"><TriangleAlert {...CARD_ICON}/><span>{job.error}</span></span>}
    </span>
    <span className="ny-job-card-badges" aria-hidden="true">
      {run && <Badge tone={run.tone} icon={job.status === 'running' ? <LoaderCircle {...CARD_ICON} className="ny-spin"/> : undefined}>{run.label}</Badge>}
      {decision && <Badge tone={decision.tone}>{decision.label}</Badge>}
      {band && <Badge tone={band.tone}><span className="ny-num">{job.score}</span> · {band.label}</Badge>}
    </span>
    <ChevronRight {...CARD_ICON} className="ny-job-card-chevron"/>
  </button>
}

/** Placeholder rows while the list loads (hidden from screen readers; the live region says "Memuat"). */
export function JobCardSkeleton({ rows = 4 }: { rows?: number }) {
  return <div className="ny-job-list" aria-hidden="true">
    {Array.from({ length: rows }, (_, at) => <span key={at} className="ny-job-card ny-job-card--skeleton">
      <span className="ny-job-card-main"><Skeleton width={`${82 - at * 9}%`} height={14}/><Skeleton width="46%" height={10}/></span>
      <span className="ny-job-card-badges"><Skeleton width="48px" height={20}/><Skeleton width="64px" height={20}/></span>
    </span>)}
  </div>
}
