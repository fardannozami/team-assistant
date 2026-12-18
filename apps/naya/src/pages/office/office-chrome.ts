import type { BadgeTone } from '../../components/ny-ui/index.ts'
import type { OfficeBadgeTone } from '../../office-state.ts'
import type { OfficeStation } from '../../types.ts'
import { stationActivity } from '../agents/agent-model.ts'
import type { OverlayKind } from './office-prefs.ts'

// Kantor chrome (redesign of the controls around the scene, NAYA_REDESIGN_RULES.md, Kantor K-1…K-10): display
// text that office-prefs.ts, hud.ts and the 2D/3D scene files (all frozen) do not carry. Ids, stored keys and
// what the scene draws stay in those files; only words shown to people are decided here.

/** Sheet titles of the four overlays (office-prefs.ts OVERLAYS keeps the ids and the full-page target). */
export const OVERLAY_TITLE: Record<OverlayKind, string> = {
  tasks: 'Papan Tugas',
  calendar: 'Kalender',
  usage: 'Pemakaian Token',
  chat: 'Tanya Naya',
}

/**
 * The station with its activity line in Indonesian (the bridge writes some in English: "Kanban: …",
 * "Reviewing: …", "On a break"), through the Agent page's stationActivity(). Applied once to the crew in
 * Office.tsx, so the 2D bubbles, the 3D tags, the panel and the detail all read the same words without any
 * change to the scene files. A station whose line is already right is returned as is.
 */
export function withDisplayActivity(station: OfficeStation): OfficeStation {
  const activity = stationActivity(station) ?? ''
  return activity === station.activity ? station : { ...station, activity }
}

/**
 * ny-ui Badge tone for a station badge (team.ts stationBadge) in the detail and the panel: the same hues the
 * scene shows (at work green, idle / standby / unclear amber, offline / asleep / not in yet grey).
 */
export const STATION_TONE: Record<OfficeBadgeTone, BadgeTone> = { good: 'success', unknown: 'warning', muted: 'neutral' }
