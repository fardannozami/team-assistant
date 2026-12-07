import { describe, expect, it } from 'vitest'
import { analytics, category, inPeriod, recordMonth, toCsv, type Job, type JobSummary } from './pages/jobs/job-model.ts'

const job = (over: Partial<JobSummary>): JobSummary => ({
  id: 'j', platform: 'Upwork', jobUrl: null, status: 'done', error: null, title: 'Dashboard', score: 70, decision: 'APPLY', winChance: null, goal: 2,
  proposalStatus: 'Draft', proposalFormat: null, sentDate: null, tag: null, createdAt: '2026-12-01T03:00:00.000Z', startedAt: null, finishedAt: null, createdBy: 'Rina',
  ...over,
})

describe('job analyzer dashboard', () => {
  it('counts a record in the month it was sent, else when it was analyzed', () => {
    expect(recordMonth(job({ sentDate: '2026-11-30' }))).toBe('2026-11')
    expect(recordMonth(job({}))).toBe('2026-12')
    const now = new Date(2026, 11, 7)
    expect(inPeriod(job({ sentDate: '2026-10-02' }), 'last-3', '', now)).toBe(true)
    expect(inPeriod(job({ sentDate: '2026-09-30' }), 'last-3', '', now)).toBe(false)
    expect(inPeriod(job({ sentDate: '2026-12-01' }), 'this-month', '', now)).toBe(true)
    expect(inPeriod(job({ sentDate: '2025-12-01' }), 'month', '2025-12', now)).toBe(true)
    expect(inPeriod(job({ sentDate: '2025-12-01' }), 'all', '', now)).toBe(true)
  })

  it('compares interview and hire rates of sent proposals by format', () => {
    const sums = analytics([
      job({ proposalStatus: 'Sent', proposalFormat: 'Format A - Problem-First', score: 80 }),
      job({ proposalStatus: 'Interview', proposalFormat: 'Format A - Problem-First', score: 60 }),
      job({ proposalStatus: 'Hired', proposalFormat: 'Format B - Portfolio-Led', score: null }),
      job({ proposalStatus: 'Draft', decision: 'SKIP', score: 40 }),
    ])
    expect(sums).toMatchObject({ sent: 3, interviewRate: 67, hired: 1, hireRate: 33, averageScore: 60 })
    expect(sums.formats).toEqual([
      { format: 'Format B - Portfolio-Led', sent: 1, interview: 100, hired: 100 },
      { format: 'Format A - Problem-First', sent: 2, interview: 50, hired: 0 },
    ])
    expect(sums.byDecision).toEqual([{ decision: 'APPLY', count: 3 }, { decision: 'CONSIDER', count: 0 }, { decision: 'SKIP', count: 1 }])
    expect(analytics([])).toMatchObject({ sent: 0, interviewRate: 0, hireRate: 0, averageScore: null, formats: [] })
  })

  it('bands scores like the API and quotes CSV cells', () => {
    expect([80, 65, 50, 49].map((score) => category(score).label)).toEqual(['Prioritas', 'Layak', 'Investigasi', 'Lewati'])
    const csv = toCsv([{ ...job({ title: 'A "quoted" job', score: 82 }), proposalText: 'Hi,\nthere' } as Job])
    expect(csv.split('\r\n')[1]).toContain('"A ""quoted"" job","Upwork","","82","Prioritas","APPLY"')
  })
})
