import { describe, expect, it } from 'vitest'
import type { OfficeStation } from '../../types.ts'
import { OVERLAY_TITLE, STATION_TONE, withDisplayActivity } from './office-chrome.ts'

const station = (state: OfficeStation['state'], activity: string): OfficeStation => ({
  id: 'naya', name: 'Naya', role: 'Hermes profile', room: 'Workspace', roomPosition: 'assigned-desk', state, seat: 1,
  currentTask: 'Riset prospek', recentActivity: 'No attributed recent activity', activity, provenance: '', freshness: '',
})

describe('Kantor chrome display text', () => {
  it('puts the bridge activity lines in Indonesian and leaves the rest of the station alone', () => {
    const working = withDisplayActivity(station('Working', 'Kanban: Riset prospek FMCG'))
    expect(working.activity).toBe('Mengerjakan: Riset prospek FMCG')
    expect(withDisplayActivity(station('Idle', 'On a break · gateway stopped')).activity).toBe('Sedang istirahat · gerbang berhenti')
    expect(withDisplayActivity(station('Collaborating', 'Reviewing: Draf artikel')).activity).toBe('Mereview: Draf artikel')
    // While reviewing, the badge already says "Mereview": the line keeps only the title.
    expect(withDisplayActivity(station('Reviewing', 'Reviewing: Draf artikel')).activity).toBe('Draf artikel')
    // Only the activity line changes; the evidence fields stay as the API sent them.
    expect(working).toMatchObject({ role: 'Hermes profile', recentActivity: 'No attributed recent activity', currentTask: 'Riset prospek' })
  })

  it('returns the same station when there is nothing to translate', () => {
    const indonesian = station('Working', 'Bekerja di team-assistant (2 sesi)')
    expect(withDisplayActivity(indonesian)).toBe(indonesian)
    const empty = station('Idle', '')
    expect(withDisplayActivity(empty)).toBe(empty)
    // "Kanban:" with no title says nothing: hidden (an empty line), as the Agent page does.
    expect(withDisplayActivity(station('Working', 'Kanban: ')).activity).toBe('')
  })

  it('titles the overlays like the menu (Papan Tugas, not Papan tugas)', () => {
    expect(OVERLAY_TITLE).toEqual({ tasks: 'Papan Tugas', calendar: 'Kalender', usage: 'Pemakaian Token', chat: 'Tanya Naya' })
  })

  it('gives every station badge tone a ny-ui Badge tone in the scene\'s hue', () => {
    expect(STATION_TONE).toEqual({ good: 'success', unknown: 'warning', muted: 'neutral' })
  })
})
