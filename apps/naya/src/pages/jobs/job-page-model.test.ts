import { describe, expect, it } from 'vitest'
import { DECISION_META, formatLabel, PROPOSAL_STATUS_LABEL, proposalStatusLabel, scoreBand } from './job-labels.ts'
import { FORMATS, PROPOSAL_STATUSES, type JobSummary } from './job-model.ts'
import { EMPTY_FILTERS, filterCount, filterJobs, isFiltering, jobChips, jobTitle, periodNow, platformsOf, recentJobs, TABS, yearsOf, type JobPeriod } from './job-page-model.ts'

const job = (over: Partial<JobSummary>): JobSummary => ({
  id: 'j', platform: 'Upwork', jobUrl: null, status: 'done', error: null, title: 'Dashboard', score: 70, decision: 'APPLY', winChance: null, goal: 2,
  proposalStatus: 'Draft', proposalFormat: null, sentDate: null, tag: null, createdAt: '2026-12-01T03:00:00.000Z', startedAt: null, finishedAt: null, createdBy: 'Rina',
  ...over,
})
const ALL: JobPeriod = { ...periodNow(new Date(2026, 11, 16)), period: 'all' }

describe('Job Analyzer labels (Fase 5C)', () => {
  it('maps every API value to Indonesian without changing the values', () => {
    expect(Object.values(DECISION_META).map((meta) => meta.label)).toEqual(['Lamar', 'Pertimbangkan', 'Lewati'])
    expect(PROPOSAL_STATUSES.map((status) => PROPOSAL_STATUS_LABEL[status])).toEqual(['Draf', 'Terkirim', 'Dilihat', 'Wawancara', 'Diterima', 'Ditolak / Tanpa Kabar'])
    expect(PROPOSAL_STATUSES).toEqual(['Draft', 'Sent', 'Viewed', 'Interview', 'Hired', 'Rejected / Ghosted'])
    expect(FORMATS.map(formatLabel)).toEqual(['Format A · Masalah dulu', 'Format B · Portofolio dulu', 'Format C · Solusi langsung'])
    expect([null, 'Tanpa format', 'Custom', 'Loom video'].map(formatLabel)).toEqual(['Tanpa format', 'Tanpa format', 'Format kustom', 'Loom video'])
    expect(proposalStatusLabel('Archived')).toBe('Archived')
    expect([85, 70, 55, 30].map((score) => scoreBand(score))).toEqual([
      { label: 'Prioritas', tone: 'success' }, { label: 'Layak', tone: 'success' }, { label: 'Investigasi', tone: 'warning' }, { label: 'Lewati', tone: 'danger' },
    ])
  })

  it('names the three tabs in Indonesian and titles an untitled job', () => {
    expect(TABS.map((tab) => tab.label)).toEqual(['Analisis', 'Proposal & Analitik', 'Pengaturan'])
    expect(jobTitle({ title: null })).toBe('Lowongan tanpa judul')
    expect(jobTitle({ title: '  ' })).toBe('Lowongan tanpa judul')
  })
})

describe('Job Analyzer page model (Fase 5C)', () => {
  const jobs = Array.from({ length: 13 }, (_, at) => job({ id: `j${at}`, title: `Job ${at}` }))

  it('keeps the ten newest for "Analisis terbaru"', () => {
    expect(recentJobs(jobs).map((item) => item.id)).toEqual(jobs.slice(0, 10).map((item) => item.id))
  })

  it('filters by decision, proposal status, platform, search and period (AND across, OR within)', () => {
    const list = [
      job({ id: 'a', decision: 'APPLY', proposalStatus: 'Sent', platform: 'Upwork', tag: 'invite', sentDate: '2026-12-10' }),
      job({ id: 'b', decision: 'SKIP', proposalStatus: 'Draft', platform: 'Contra', title: null }),
      job({ id: 'c', decision: null, status: 'running', proposalStatus: 'Draft', platform: 'Dribbble', createdAt: '2025-03-02T00:00:00.000Z' }),
    ]
    const ids = (filters: typeof EMPTY_FILTERS, range = ALL) => filterJobs(list, filters, range, new Date(2026, 11, 16)).map((item) => item.id)
    expect(ids(EMPTY_FILTERS)).toEqual(['a', 'b', 'c'])
    expect(ids({ ...EMPTY_FILTERS, decisions: ['APPLY', 'SKIP'] })).toEqual(['a', 'b'])
    expect(ids({ ...EMPTY_FILTERS, statuses: ['Draft'], platforms: ['Contra'] })).toEqual(['b'])
    expect(ids({ ...EMPTY_FILTERS, query: 'INVITE' })).toEqual(['a'])
    expect(ids({ ...EMPTY_FILTERS, query: 'tanpa judul' })).toEqual(['b'])
    expect(ids(EMPTY_FILTERS, { ...ALL, period: 'this-month' })).toEqual(['a', 'b'])
    expect(ids(EMPTY_FILTERS, { period: 'month', year: '2025', month: '03' })).toEqual(['c'])
  })

  it('makes one chip per value, counts filters and lists platforms and years', () => {
    const filters = { query: ' figma ', decisions: ['CONSIDER' as const], statuses: ['Rejected / Ghosted' as const], platforms: ['Contra'] }
    expect(jobChips(filters).map((chip) => chip.label)).toEqual(['Kata kunci "figma"', 'Keputusan Pertimbangkan', 'Status Ditolak / Tanpa Kabar', 'Platform Contra'])
    expect(jobChips(filters)[1]!.next.decisions).toEqual([])
    expect(filterCount(filters)).toBe(3)
    expect(isFiltering({ ...EMPTY_FILTERS, query: ' ' })).toBe(false)
    expect(platformsOf([job({ platform: 'Upwork' }), job({ platform: 'Contra' }), job({ platform: 'Upwork' })])).toEqual(['Contra', 'Upwork'])
    expect(yearsOf([job({ sentDate: '2024-05-01' }), job({ createdAt: '2025-01-01T00:00:00.000Z' })], new Date(2026, 0, 1))).toEqual(['2026', '2025', '2024'])
  })
})
