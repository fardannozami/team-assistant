import { NAYA_ROSTER } from '@repo/shared/naya-roster'
import { describe, expect, it } from 'vitest'
import type { RuntimeSnapshot } from '../../types.ts'
import { agentCards, agentChips, agentTitle, EMPTY_FILTERS, filterCards, filterRoster, gatewayTone, missingTools, rosterPillars, stationActivity } from './agent-model.ts'

const RUNTIME: RuntimeSnapshot = {
  profiles: { availability: 'available', data: [{ name: 'naya', model: 'gemini-3.5-flash', gateway: 'Running' }, { name: 'ceo', model: 'gemini-3.5-flash-lite', gateway: 'Stopped' }] },
  openCode: { availability: 'available', data: '1.14.2' },
  claudeCode: { availability: 'available', data: '2.1.12 (Claude Code)' },
  fetchedAt: '2026-12-16T03:00:00.000Z',
}

describe('agent page model', () => {
  it('tells the two coding tools apart, which format.ts both calls "Coder"', () => {
    expect(agentTitle('opencode')).toBe('Coder · OpenCode')
    expect(agentTitle('claude-code')).toBe('Coder · Claude Code')
    expect(agentTitle('naya', { name: 'Naya' })).toBe('Naya')
    expect(agentTitle('ceo')).toBe('ceo')
  })

  it('lists the Hermes profiles, then the installed tools, with Indonesian sources', () => {
    expect(agentCards(RUNTIME).map((card) => [card.id, card.kind, card.source, card.gateway])).toEqual([
      ['naya', 'hermes', 'Profil Hermes', 'Running'],
      ['ceo', 'hermes', 'Profil Hermes', 'Stopped'],
      ['opencode', 'cli', 'Alat CLI · OpenCode', undefined],
      ['claude-code', 'cli', 'Alat CLI · Claude Code', undefined],
    ])
    const withoutTools: RuntimeSnapshot = { ...RUNTIME, openCode: { availability: 'unavailable', data: '' }, claudeCode: undefined }
    expect(agentCards(withoutTools).map((card) => card.id)).toEqual(['naya', 'ceo'])
    // A tool the API does not report at all (older API) is not called missing.
    expect(missingTools(withoutTools)).toEqual(['OpenCode'])
    expect(agentCards({ ...RUNTIME, profiles: { availability: 'unavailable', data: [] } }).map((card) => card.id)).toEqual(['opencode', 'claude-code'])
  })

  it('searches and filters cards and roster on fields that exist', () => {
    const cards = agentCards(RUNTIME)
    const title = (card: { id: string }) => agentTitle(card.id)
    expect(filterCards(cards, { ...EMPTY_FILTERS, query: 'claude' }, title).map((card) => card.id)).toEqual(['claude-code'])
    expect(filterCards(cards, { ...EMPTY_FILTERS, kinds: ['cli'] }, title)).toHaveLength(2)
    expect(filterRoster(NAYA_ROSTER, EMPTY_FILTERS)).toHaveLength(NAYA_ROSTER.length)
    expect(filterRoster(NAYA_ROSTER, { ...EMPTY_FILTERS, statuses: ['inactive'] }).every((agent) => !agent.available)).toBe(true)
    expect(filterRoster(NAYA_ROSTER, { ...EMPTY_FILTERS, query: '2b' }).map((agent) => agent.label)).toEqual(['2B'])
    const pillar = rosterPillars(NAYA_ROSTER)[1]!
    expect(filterRoster(NAYA_ROSTER, { ...EMPTY_FILTERS, pillars: [pillar] }).every((agent) => agent.pillar === pillar)).toBe(true)
  })

  it('makes one removable chip per active value', () => {
    const chips = agentChips({ query: ' naya ', kinds: ['hermes'], statuses: ['active'], pillars: ['Umum'] })
    expect(chips.map((chip) => chip.label)).toEqual(['Kata kunci "naya"', 'Jenis Profil Hermes', 'Roster Aktif', 'Umum'])
    expect(chips[1]!.next.kinds).toEqual([])
    expect(gatewayTone('Running')).toBe('success')
    expect(gatewayTone('Stopped')).toBe('danger')
    expect(gatewayTone('Unknown')).toBe('warning')
  })
})

describe('what an agent is doing, in Indonesian (Bug #3)', () => {
  it('words the bridge\'s activity lines without saying the state twice', () => {
    // mission-control.ts activityLabel: the four lines it writes itself.
    expect(stationActivity({ state: 'Reviewing', activity: 'Reviewing: Draf artikel Q4' })).toBe('Draf artikel Q4')
    expect(stationActivity({ state: 'Working', activity: 'Kanban: Riset prospek: klinik gigi' })).toBe('Mengerjakan: Riset prospek: klinik gigi')
    expect(stationActivity({ state: 'Idle', activity: 'On a break · gateway stopped' })).toBe('Sedang istirahat · gerbang berhenti')
    expect(stationActivity({ state: 'Idle', activity: 'On a break' })).toBe('Sedang istirahat')
    // Its probe labels (ACTIVITY_LABELS and the OpenCode driver).
    expect(stationActivity({ state: 'Collaborating', activity: 'Replying to a chat' })).toBe('Membalas chat')
    expect(stationActivity({ state: 'Working', activity: 'Using tools' })).toBe('Memakai alat')
    expect(stationActivity({ state: 'Working', activity: 'Running a scheduled job' })).toBe('Menjalankan tugas terjadwal')
    expect(stationActivity({ state: 'Working', activity: 'Working on a request' })).toBe('Mengerjakan permintaan')
    expect(stationActivity({ state: 'Working', activity: 'Building via OpenCode' })).toBe('Membangun lewat OpenCode')
  })

  it('keeps Indonesian and unknown lines as they are, and gives nothing for an empty one', () => {
    expect(stationActivity({ state: 'Working', activity: 'Bekerja di team-assistant (2 sesi)' })).toBe('Bekerja di team-assistant (2 sesi)')
    expect(stationActivity({ state: 'Working', activity: 'Ngoding atas perintah naya' })).toBe('Ngoding atas perintah naya')
    expect(stationActivity({ state: 'Working', activity: 'Riset prospek' })).toBe('Riset prospek')
    // A review line on a state that does not say it yet keeps the verb.
    expect(stationActivity({ state: 'Working', activity: 'Reviewing: Draf artikel Q4' })).toBe('Mereview: Draf artikel Q4')
    expect(stationActivity({ state: 'Idle', activity: '' })).toBeUndefined()
    expect(stationActivity({ state: 'Working', activity: 'Kanban: ' })).toBeUndefined()
  })
})
