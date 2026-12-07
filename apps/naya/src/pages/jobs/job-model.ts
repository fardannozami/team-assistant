// Job Analyzer: shapes from the API (/naya/jobs) and the sums the dashboard shows.

export type JobStatus = 'queued' | 'running' | 'done' | 'failed'
export type Section = 'job' | 'jobInfo' | 'client' | 'competition'
export type Decision = 'APPLY' | 'CONSIDER' | 'SKIP'

export const PROPOSAL_STATUSES = ['Draft', 'Sent', 'Viewed', 'Interview', 'Hired', 'Rejected / Ghosted'] as const
export type ProposalStatus = typeof PROPOSAL_STATUSES[number]
export const FORMATS = ['Format A - Problem-First', 'Format B - Portfolio-Led', 'Format C - Direct Solution'] as const

export interface JobFields {
  title?: string; desc?: string; budgetType?: '' | 'Hourly' | 'Fixed price'; budget?: string; duration?: string; level?: string
  payVerified?: '' | 'Ya' | 'Tidak'; spent?: string; hireRate?: string; rating?: string; posted?: string; location?: string; clientNote?: string
  proposals?: string; interviewing?: string; invites?: string; lastViewed?: string; postedAgo?: string
}

/** A row of the list: enough for the cards and the dashboard. */
export interface JobSummary {
  id: string
  platform: string
  jobUrl: string | null
  status: JobStatus
  error: string | null
  title: string | null
  score: number | null
  decision: Decision | null
  winChance: string | null
  goal: number
  proposalStatus: ProposalStatus
  proposalFormat: string | null
  sentDate: string | null
  tag: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  createdBy: string | null
}

export interface Criterion { name: string; score: number; max: number; reason: string }

export interface Job extends Omit<JobSummary, 'createdBy'> {
  pageText: string | null
  fields: JobFields
  extra: string | null
  imageSections: Section[]
  result: { criteria: Criterion[]; redFlags: string[]; questions: string[]; sourceNote?: string; imported?: boolean } | null
  analysis: string | null
  proposalText: string | null
  externalId: string | null
  createdBy: string | null
}

export interface JobSettings { profile: string; proposalRules: string; defaultProposalRules: string; updatedAt: string | null; updatedBy: string | null }

export const STATUS: Record<JobStatus, { label: string; tone: string }> = {
  queued: { label: 'Antre', tone: 'muted' },
  running: { label: 'Dianalisis', tone: 'info' },
  done: { label: 'Selesai', tone: 'good' },
  failed: { label: 'Gagal', tone: 'bad' },
}

export const DECISION_TONE: Record<Decision, string> = { APPLY: 'good', CONSIDER: 'unknown', SKIP: 'bad' }

export const SECTIONS: { id: Section; title: string; hint: string }[] = [
  { id: 'job', title: 'Judul & deskripsi', hint: 'Crop hanya area judul dan deskripsi job' },
  { id: 'jobInfo', title: 'Info lowongan', hint: 'Budget, durasi, level, connects' },
  { id: 'client', title: 'Info klien', hint: 'Payment, spent, rating, lokasi, jobs posted' },
  { id: 'competition', title: 'Kompetisi', hint: 'Proposals, interviewing, invites, waktu posting' },
]

export const GOALS = [
  { value: 1, label: 'Analisis job saja', hint: 'Untuk memutuskan apakah layak dilamar' },
  { value: 2, label: 'Analisis + proposal', hint: 'Proposal hanya ditulis jika APPLY atau CONSIDER' },
  { value: 3, label: 'Analisis + proposal + peluang menang', hint: 'Termasuk faktor yang menaikkan dan menurunkan peluang' },
] as const

/** 80+ priority, 65–79 worth it, 50–64 needs a closer look, under 50 skip (same bands as the API). */
export function category(score: number): { label: string; tone: string } {
  if (score >= 80) return { label: 'Prioritas', tone: 'good' }
  if (score >= 65) return { label: 'Layak', tone: 'good' }
  if (score >= 50) return { label: 'Investigasi', tone: 'unknown' }
  return { label: 'Lewati', tone: 'bad' }
}

export type Period = 'all' | 'this-month' | 'last-3' | 'last-6' | 'last-12' | 'month'

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`

/** The month a record counts in: when it was sent, else when it was analyzed. */
export function recordMonth(job: Pick<JobSummary, 'sentDate' | 'createdAt'>): string {
  if (job.sentDate && /^\d{4}-\d{2}/.test(job.sentDate)) return job.sentDate.slice(0, 7)
  const created = new Date(job.createdAt)
  return Number.isNaN(created.getTime()) ? '' : monthKey(created)
}

/** `month` is "YYYY-MM" for the "Pilih bulan" period. */
export function inPeriod(job: Pick<JobSummary, 'sentDate' | 'createdAt'>, period: Period, month: string, now = new Date()): boolean {
  if (period === 'all') return true
  const key = recordMonth(job)
  if (!key) return false
  if (period === 'month') return key === month
  const back = period === 'this-month' ? 1 : period === 'last-3' ? 3 : period === 'last-6' ? 6 : 12
  const start = monthKey(new Date(now.getFullYear(), now.getMonth() - back + 1, 1))
  return key >= start && key <= monthKey(now)
}

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)
const reachedInterview = (job: JobSummary) => job.proposalStatus === 'Interview' || job.proposalStatus === 'Hired'

/** The dashboard's numbers over the records in the period: sent, interview and hire rates, by status and by format. */
export function analytics(jobs: JobSummary[]) {
  const sent = jobs.filter((job) => job.proposalStatus !== 'Draft')
  const interviews = sent.filter(reachedInterview).length
  const hired = sent.filter((job) => job.proposalStatus === 'Hired').length
  const scored = jobs.filter((job) => job.score !== null)
  const formats = [...new Set(sent.map((job) => job.proposalFormat || 'Tanpa format'))].map((format) => {
    const group = sent.filter((job) => (job.proposalFormat || 'Tanpa format') === format)
    return { format, sent: group.length, interview: percent(group.filter(reachedInterview).length, group.length), hired: percent(group.filter((job) => job.proposalStatus === 'Hired').length, group.length) }
  }).sort((a, b) => b.interview - a.interview || b.sent - a.sent)
  return {
    sent: sent.length,
    interviewRate: percent(interviews, sent.length),
    hired,
    hireRate: percent(hired, sent.length),
    averageScore: scored.length ? Math.round(scored.reduce((sum, job) => sum + (job.score ?? 0), 0) / scored.length) : null,
    byStatus: PROPOSAL_STATUSES.map((status) => ({ status, count: jobs.filter((job) => job.proposalStatus === status).length })),
    byDecision: (['APPLY', 'CONSIDER', 'SKIP'] as const).map((decision) => ({ decision, count: jobs.filter((job) => job.decision === decision).length })),
    formats,
  }
}

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`

/** A spreadsheet of the full records (from /export), one proposal per row. */
export function toCsv(jobs: Job[]): string {
  const header = ['title', 'platform', 'jobUrl', 'score', 'category', 'decision', 'winChance', 'proposalStatus', 'proposalFormat', 'sentDate', 'tag', 'createdAt', 'proposalText']
  const rows = jobs.map((job) => [job.title, job.platform, job.jobUrl, job.score, job.score === null ? '' : category(job.score).label, job.decision, job.winChance, job.proposalStatus, job.proposalFormat, job.sentDate, job.tag, job.createdAt, job.proposalText])
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}

export function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
