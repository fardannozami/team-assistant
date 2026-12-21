import { describe, expect, it } from 'vitest'
import type { DashboardSnapshot, OfficeStation } from '../../types.ts'
import type { HudItem } from './hud.ts'
import { channelStatusLabel, crewNote, displayHud, formatClock, formatDayTime, OVERLAY_TITLE, sourceLine, STATION_TONE, stationHue, withDisplayActivity } from './office-chrome.ts'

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

  it('calls the Hermes gateway "gerbang" in activity lines already in Indonesian', () => {
    expect(withDisplayActivity(station('Idle', 'Istirahat · gateway berhenti')).activity).toBe('Istirahat · gerbang berhenti')
    expect(withDisplayActivity(station('Idle', 'Gateway mati')).activity).toBe('Gerbang mati')
  })

  it('titles the overlays like the menu (Papan Tugas, not Papan tugas)', () => {
    expect(OVERLAY_TITLE).toEqual({ tasks: 'Papan Tugas', calendar: 'Kalender', usage: 'Pemakaian Token', chat: 'Tanya Naya' })
  })

  it('gives every station badge tone a ny-ui Badge tone in the scene\'s hue', () => {
    expect(STATION_TONE).toEqual({ good: 'success', unknown: 'warning', muted: 'neutral' })
  })

  it('writes times the Indonesian way, 24 hours with dots, and leaves unreadable input as is', () => {
    const loaded = new Date(2026, 11, 18, 18, 3, 43).toISOString()
    expect(formatClock(loaded)).toBe('18.03.43')
    expect(formatDayTime(new Date(2026, 11, 19, 2, 0).toISOString())).toBe('19 Des, 02.00')
    expect(formatClock(undefined)).toBe('—')
    expect(formatDayTime('besok pagi')).toBe('besok pagi')
  })

  it('reads the HUD in Indonesian: Gerbang, and the next cron run as a short local date', () => {
    const items: HudItem[] = [
      { label: 'Kru aktif', value: '4/6' },
      { label: 'Gateway', value: '3/4', page: 'Agents', title: 'Profil yang gateway Hermes-nya berjalan (agent khusus CLI tidak butuh gateway)' },
      { label: 'Cron berikutnya', value: '12/19/2026, 2:00:00 AM' },
    ]
    const nextRun = new Date(2026, 11, 19, 2, 0).toISOString()
    const dashboard = { calendar: { availability: 'available', count: 4, active: 4, paused: 0, nextRun } } as unknown as DashboardSnapshot
    const shown = displayHud(items, dashboard)
    expect(shown.map((item) => [item.label, item.value])).toEqual([['Kru aktif', '4/6'], ['Gerbang', '3/4'], ['Cron berikutnya', '19 Des, 02.00']])
    // The link and the rest of the chip stay; the first chip is passed through untouched.
    expect(shown[1]).toMatchObject({ page: 'Agents', title: 'Profil yang gerbang Hermes-nya berjalan (agent khusus CLI tidak butuh gerbang)' })
    expect(shown[0]).toBe(items[0])
    // Without a dashboard the cron chip keeps hud.ts's value.
    expect(displayHud(items, null)[2].value).toBe('12/19/2026, 2:00:00 AM')
  })

  it('states the panel source like SourceStatus, in sentence case with a 24-hour time', () => {
    const fetchedAt = new Date(2026, 11, 18, 18, 3, 43).toISOString()
    expect(sourceLine({ status: 'ready', data: null }, true, fetchedAt)).toEqual({ live: true, status: 'Sumber langsung', loaded: 'Dimuat 18.03.43' })
    expect(sourceLine({ status: 'ready', data: null, stale: true }, true, fetchedAt)).toEqual({ live: false, status: 'Data lama (gagal memuat ulang)', loaded: 'Dimuat 18.03.43' })
    expect(sourceLine({ status: 'pending' }, false, undefined)).toEqual({ live: false, status: 'Menghubungkan', loaded: 'Menunggu data' })
    expect(sourceLine({ status: 'failed' }, false, undefined).status).toBe('Tidak tersedia')
  })

  it('translates the channel statuses and keeps an unknown one as sent', () => {
    expect(['Connected', 'Configured', 'Paired'].map(channelStatusLabel)).toEqual(['Terhubung', 'Terkonfigurasi', 'Paired'])
  })

  it('gives each crew state its own badge hue; colleagues off duty are grey, on standby amber', () => {
    const states: OfficeStation['state'][] = ['Working', 'Collaborating', 'Reviewing', 'Idle', 'Offline', 'Unknown']
    expect(states.map((state) => stationHue(station(state, '')))).toEqual(['working', 'collaborating', 'reviewing', 'idle', 'offline', 'unknown'])
    const colleague = (presence: NonNullable<OfficeStation['employee']>['presence'], offShift = false): OfficeStation => ({ ...station(presence === 'working' ? 'Working' : 'Idle', ''), employee: { presence, offShift, team: 'Dev', tasks: [] } })
    expect([colleague('working'), colleague('standby'), colleague('resting'), colleague('absent'), colleague('resting', true)].map(stationHue)).toEqual(['working', 'idle', 'offline', 'offline', 'offline'])
  })

  it('does not repeat the name under it: a role equal to the name gives way to a short status', () => {
    const opencode: OfficeStation = { ...station('Offline', ''), id: 'opencode', name: 'OpenCode', role: 'OpenCode' }
    expect(crewNote(opencode)).toBe('Tidak aktif')
    expect(crewNote({ ...opencode, state: 'Working' })).toBe('Sedang bekerja')
    expect(crewNote(station('Working', 'Mengerjakan: Riset'))).toBe('Mengerjakan: Riset')
    expect(crewNote(station('Idle', ''))).toBe('Hermes profile')
  })
})
