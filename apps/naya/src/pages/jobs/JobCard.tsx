import { formatRelative } from '../../format.ts'
import { category, DECISION_TONE, STATUS, type JobSummary } from './job-model.ts'

export function JobCard({ job, onOpen }: { job: JobSummary; onOpen: (id: string) => void }) {
  const band = job.score !== null ? category(job.score) : undefined
  return <button type="button" className="card job-card" onClick={() => onOpen(job.id)}>
    <span className="job-card-main">
      <strong>{job.title || 'Untitled job'}</strong>
      <small>{[job.platform, job.proposalFormat, job.proposalStatus, job.tag, job.createdBy, formatRelative(job.createdAt)].filter(Boolean).join(' · ')}</small>
      {job.status === 'failed' && job.error && <small className="text-bad">{job.error}</small>}
    </span>
    <span className="job-card-badges">
      {job.status !== 'done' && <span className={`badge ${STATUS[job.status].tone}`}>{STATUS[job.status].label}</span>}
      {job.decision && <span className={`badge ${DECISION_TONE[job.decision]}`}>{job.decision}</span>}
      {band && <span className={`badge ${band.tone}`}>{job.score} · {band.label}</span>}
    </span>
  </button>
}
