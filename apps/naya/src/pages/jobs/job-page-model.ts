import type { FilterChip } from '../board/board-model.ts'
import { DECISION_META, PERIOD_OPTIONS, proposalStatusLabel, UNTITLED } from './job-labels.ts'
import { inPeriod, type Decision, type JobSummary, type Period, type ProposalStatus } from './job-model.ts'

// Job Analyzer (Fase 5C, NAYA_REDESIGN_RULES.md §5.4 + R-F5): the page's tabs, the "Analisis terbaru" slice and
// the Proposal & Analitik filters as pure data. Filter state lives in the page only (§1.1: no localStorage, no
// ?query in the hash). The period is a select in the toolbar, not a chip (like the board switcher, G-41).

export type JobTab = 'analyzer' | 'dashboard' | 'settings'
export const TABS: { id: JobTab; label: string }[] = [
  { id: 'analyzer', label: 'Analisis' },
  { id: 'dashboard', label: 'Proposal & Analitik' },
  { id: 'settings', label: 'Pengaturan' },
]

/** "Analisis terbaru": the newest ten (the API sends the list newest first). */
export const RECENT_LIMIT = 10
export const recentJobs = (jobs: JobSummary[]) => jobs.slice(0, RECENT_LIMIT)

export const jobTitle = (job: Pick<JobSummary, 'title'>) => job.title?.trim() || UNTITLED

export interface JobFilters { query: string; decisions: Decision[]; statuses: ProposalStatus[]; platforms: string[] }
export const EMPTY_FILTERS: JobFilters = { query: '', decisions: [], statuses: [], platforms: [] }

export interface JobPeriod { period: Period; year: string; month: string }
export const periodNow = (now = new Date()): JobPeriod => ({ period: 'all', year: String(now.getFullYear()), month: String(now.getMonth() + 1).padStart(2, '0') })

/** Search reads the title, the platform, the tag and who analyzed it (case-insensitive). */
export function matchesQuery(job: JobSummary, query: string): boolean {
  const needle = query.trim().toLowerCase()
  return !needle || [jobTitle(job), job.platform, job.tag, job.createdBy].some((field) => field?.toLowerCase().includes(needle))
}

/** AND across dimensions, OR within one (as on Papan Tugas); then the period. */
export function filterJobs(jobs: JobSummary[], filters: JobFilters, range: JobPeriod, now = new Date()): JobSummary[] {
  return jobs.filter((job) => (!filters.decisions.length || (job.decision !== null && filters.decisions.includes(job.decision)))
    && (!filters.statuses.length || filters.statuses.includes(job.proposalStatus))
    && (!filters.platforms.length || filters.platforms.includes(job.platform))
    && matchesQuery(job, filters.query)
    && inPeriod(job, range.period, `${range.year}-${range.month}`, now))
}

export const filterCount = (filters: JobFilters) => filters.decisions.length + filters.statuses.length + filters.platforms.length
export const isFiltering = (filters: JobFilters) => filterCount(filters) > 0 || filters.query.trim() !== ''

/** Platforms present in the records (Upwork, Contra, or a name typed for "Platform lain"), A–Z. */
export const platformsOf = (jobs: JobSummary[]) => [...new Set(jobs.map((job) => job.platform).filter(Boolean))].sort((a, b) => a.localeCompare(b))

/** Years to pick for "Pilih bulan": this year plus every year a record counts in, newest first. */
export function yearsOf(jobs: JobSummary[], now = new Date()): string[] {
  return [...new Set([String(now.getFullYear()), ...jobs.map((job) => (job.sentDate ?? job.createdAt).slice(0, 4)).filter((value) => /^\d{4}$/.test(value))])].sort().reverse()
}

export const periodLabel = (period: Period) => PERIOD_OPTIONS.find((option) => option.value === period)?.label ?? period

/** One removable chip per active value, plus the search words. */
export function jobChips(filters: JobFilters): FilterChip<JobFilters>[] {
  const query = filters.query.trim()
  return [
    ...(query ? [{ id: 'query', label: `Kata kunci "${query}"`, next: { ...filters, query: '' } }] : []),
    ...filters.decisions.map((value) => ({ id: `decision:${value}`, label: `Keputusan ${DECISION_META[value].label}`, next: { ...filters, decisions: filters.decisions.filter((item) => item !== value) } })),
    ...filters.statuses.map((value) => ({ id: `status:${value}`, label: `Status ${proposalStatusLabel(value)}`, next: { ...filters, statuses: filters.statuses.filter((item) => item !== value) } })),
    ...filters.platforms.map((value) => ({ id: `platform:${value}`, label: `Platform ${value}`, next: { ...filters, platforms: filters.platforms.filter((item) => item !== value) } })),
  ]
}

export const toggle = <T>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])
