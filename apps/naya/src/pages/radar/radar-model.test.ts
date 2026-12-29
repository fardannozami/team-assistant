import { describe, expect, it } from 'vitest'
import { cooldownMinutes, EMPTY_FILTERS, emptyText, isFiltering, jobTypeLabel, locationText, markAnnouncement, monogram, monogramTone, radarPath, withMark, type RadarJob } from './radar-model.ts'

const job = (over: Partial<RadarJob> = {}): RadarJob => ({
  id: 'r1', source: 'himalayas', sourceLabel: 'Himalayas', category: 'uiux', title: 'Senior Product Designer', company: 'Nusantara Labs', location: 'Indonesia',
  salary: null, jobType: 'full-time', tags: [], url: 'https://himalayas.app/x', summary: null, postedAt: '2026-12-27T00:00:00.000Z', fetchedAt: '2026-12-27T00:00:00.000Z',
  isActive: true, saved: false, applied: false, note: null, markedByName: null, markedAt: null, ...over,
})

describe('the list address', () => {
  it('sends only the filters that narrow, and the page', () => {
    expect(radarPath(EMPTY_FILTERS)).toBe('/api/radar?limit=30')
    expect(radarPath({ category: 'uiux', mark: 'saved', source: 'greenhouse', query: '  react native ' }, 30)).toBe('/api/radar?category=uiux&mark=saved&source=greenhouse&q=react+native&limit=30&offset=30')
    expect(radarPath({ ...EMPTY_FILTERS, category: 'developer' }, 0, 60)).toBe('/api/radar?category=developer&limit=60')
    expect(isFiltering(EMPTY_FILTERS)).toBe(false)
    expect(isFiltering({ ...EMPTY_FILTERS, query: ' ' })).toBe(false)
    expect(isFiltering({ ...EMPTY_FILTERS, mark: 'applied' })).toBe(true)
  })
})

describe('labels', () => {
  it('monogram from the company, a stable token tone, never an external logo', () => {
    expect(monogram('GitLab')).toBe('GI')
    expect(monogram('Kopi Digital')).toBe('KD')
    expect(monogram('  (Acme) Inc. ')).toBe('AI')
    expect(monogram('')).toBe('?')
    expect(monogramTone('GitLab')).toBe(monogramTone('gitlab'))
    expect(monogramTone('GitLab')).toBeGreaterThanOrEqual(1)
  })

  it('location reads as remote, job types in Indonesian', () => {
    expect(locationText(null)).toBe('Remote')
    expect(locationText('Worldwide')).toBe('Remote')
    expect(locationText('Indonesia')).toBe('Remote · Indonesia')
    expect(locationText('Remote, EMEA')).toBe('Remote, EMEA')
    expect(jobTypeLabel('full-time')).toBe('Penuh waktu')
    expect(jobTypeLabel('contract')).toBe('Kontrak')
    expect(jobTypeLabel('hourly')).toBeNull()
    expect(jobTypeLabel(null)).toBeNull()
  })

  it('cooldown in whole minutes, none once it passed', () => {
    const now = Date.parse('2026-12-28T10:00:00.000Z')
    expect(cooldownMinutes('2026-12-28T10:03:10.000Z', now)).toBe(4)
    expect(cooldownMinutes('2026-12-28T10:00:20.000Z', now)).toBe(1)
    expect(cooldownMinutes('2026-12-28T09:59:00.000Z', now)).toBeNull()
    expect(cooldownMinutes(null, now)).toBeNull()
  })

  it('empty states per view', () => {
    expect(emptyText({ ...EMPTY_FILTERS, query: 'figma' }, true).body).toContain('"figma"')
    expect(emptyText({ ...EMPTY_FILTERS, mark: 'saved' }, true).title).toBe('Belum ada lowongan yang ditandai')
    expect(emptyText({ ...EMPTY_FILTERS, mark: 'applied' }, true).title).toBe('Belum ada lowongan yang dilamar')
    expect(emptyText(EMPTY_FILTERS, false).title).toBe('Radar belum punya lowongan')
    expect(emptyText({ ...EMPTY_FILTERS, category: 'uiux' }, true).title).toBe('Tidak ada lowongan yang cocok')
  })
})

describe('marks', () => {
  it('replaces one opening and says what changed', () => {
    const jobs = [job(), job({ id: 'r2', title: 'Backend Engineer' })]
    const next = withMark(jobs, { id: 'r2', saved: true, applied: false, note: null, markedByName: 'Raka', markedAt: '2026-12-28T00:00:00.000Z' })
    expect(next[0]).toBe(jobs[0])
    expect(next[1]).toMatchObject({ saved: true, markedByName: 'Raka', title: 'Backend Engineer' })
    expect(markAnnouncement(job(), 'saved', { ...next[1]!, saved: true })).toBe('Senior Product Designer ditandai untuk tim.')
    expect(markAnnouncement(job(), 'applied', { ...next[1]!, applied: false })).toBe('Status dilamar Senior Product Designer dibatalkan.')
    expect(markAnnouncement(job(), 'note', { ...next[1]!, note: null })).toBe('Catatan untuk Senior Product Designer dihapus.')
  })
})
