import { type BadgeTone, CARD_ICON } from '../../components/ny-ui/index.ts'
import type { OfficeBadgeTone } from '../../office-state.ts'
import type { RequestState } from '../../request-state.ts'
import { stationBadge } from '../../team.ts'
import type { DashboardSnapshot, OfficeState, OfficeStation } from '../../types.ts'
import { stationActivity } from '../agents/agent-model.ts'
import type { HudItem } from './hud.ts'
import type { OverlayKind } from './office-prefs.ts'

// Kantor chrome (redesign of the controls around the scene, NAYA_REDESIGN_RULES.md): display text that
// office-prefs.ts, hud.ts and the 2D/3D scene files do not carry. Ids, stored keys and what the scene draws
// stay in those files; only words shown to people are decided here.

/** Sheet titles of the four overlays (office-prefs.ts OVERLAYS keeps the ids and the full-page target). */
export const OVERLAY_TITLE: Record<OverlayKind, string> = {
  tasks: 'Papan Tugas',
  calendar: 'Kalender',
  usage: 'Pemakaian Token',
  chat: 'Tanya Naya',
}

/**
 * The station with its activity line in Indonesian (the bridge writes some in English: "Kanban: …",
 * "Reviewing: …", "On a break"), through the Agent page's stationActivity(), and Hermes' "gateway" called
 * "gerbang" as everywhere else in Kantor. Applied once to the crew in Office.tsx, so the 2D bubbles, the 3D
 * tags, the panel and the detail all read the same words without any change to the scene files. A station
 * whose line is already right is returned as is.
 */
export function withDisplayActivity(station: OfficeStation): OfficeStation {
  const activity = (stationActivity(station) ?? '').replace(/\bgateway\b/gi, (word) => word[0] === 'G' ? 'Gerbang' : 'gerbang')
  return activity === station.activity ? station : { ...station, activity }
}

/**
 * ny-ui Badge tone for a station badge tone (team.ts stationBadge): at work green, idle / standby / unclear
 * amber, offline / asleep / not in yet grey. The crew list and the detail use stationHue() for finer hues.
 */
export const STATION_TONE: Record<OfficeBadgeTone, BadgeTone> = { good: 'success', unknown: 'warning', muted: 'neutral' }

/** One hue per crew state, so Bekerja, Berdiskusi, Mereview, Santai and Offline tell apart at a glance. */
export type StationHue = 'working' | 'collaborating' | 'reviewing' | 'idle' | 'offline' | 'unknown'
const STATE_HUE: Record<OfficeState, StationHue> = { Working: 'working', Collaborating: 'collaborating', Reviewing: 'reviewing', Idle: 'idle', Offline: 'offline', Unknown: 'unknown' }
/** Badge tone per hue; "reviewing" (violet) and "unknown" (dashed) are drawn in ny-office.css over their tone. */
export const HUE_TONE: Record<StationHue, BadgeTone> = { working: 'success', collaborating: 'info', reviewing: 'info', idle: 'warning', offline: 'neutral', unknown: 'neutral' }
const TONE_HUE: Record<OfficeBadgeTone, StationHue> = { good: 'working', unknown: 'unknown', muted: 'offline' }

/** The hue of a station's badge: colleagues off for the day are grey, on standby amber; agents by their state. */
export function stationHue(station: OfficeStation): StationHue {
  const employee = station.employee
  if (employee && (employee.offShift || employee.presence === 'resting' || employee.presence === 'absent')) return 'offline'
  if (employee?.presence === 'standby') return 'idle'
  // A state the API adds later falls back to the badge's own tone.
  return STATE_HUE[station.state] ?? TONE_HUE[stationBadge(station).tone]
}

/** Icons in the scene's name tags and bubbles (locked, colleague, asleep): CARD_ICON at 12px, to sit with 12px text. */
export const TAG_ICON = { ...CARD_ICON, size: 12 }

const STATE_NOTE: Record<OfficeState, string> = {
  Working: 'Sedang bekerja', Collaborating: 'Sedang berdiskusi', Reviewing: 'Sedang mereview', Idle: 'Sedang santai', Offline: 'Tidak aktif', Unknown: 'Status belum jelas',
}

/**
 * The line under a name in the crew list: what the station is doing, else its role; a role that only repeats
 * the name (OpenCode · OpenCode) gives way to a short status ("Tidak aktif").
 */
export function crewNote(station: OfficeStation): string {
  const line = (station.activity || station.role).trim()
  return line && line.toLowerCase() !== station.name.trim().toLowerCase() ? line : STATE_NOTE[station.state] ?? ''
}

const CHANNEL_STATUS: Record<string, string> = { Connected: 'Terhubung', Configured: 'Terkonfigurasi', Disconnected: 'Terputus', Error: 'Bermasalah', Unknown: 'Tidak diketahui' }
/** A messaging channel's status in Indonesian (the API sends Connected / Configured); anything else as is. */
export const channelStatusLabel = (status: string) => CHANNEL_STATUS[status] ?? status

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const dayTime = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
const parsed = (iso: string | undefined) => { const time = iso ? Date.parse(iso) : Number.NaN; return Number.isFinite(time) ? new Date(time) : undefined }

/** A time of day the Indonesian way, 24 hours with dots: 18.03.43. Unreadable input is shown as is. */
export function formatClock(iso: string | undefined): string {
  const date = parsed(iso)
  return date ? clock.format(date) : iso || '—'
}

/** A date and time the Indonesian way, short: 19 Des, 02.00. Unreadable input is shown as is. */
export function formatDayTime(iso: string | undefined): string {
  const date = parsed(iso)
  return date ? dayTime.format(date) : iso || '—'
}

/**
 * The source line on top of the crew list: the same states as ui.tsx SourceStatus (that file stays as it is),
 * in sentence case with an Indonesian 24-hour time ("Dimuat 18.03.43").
 */
export function sourceLine(request: RequestState<unknown>, available: boolean, fetchedAt: string | undefined): { live: boolean; status: string; loaded: string } {
  const stale = request.status === 'ready' && Boolean(request.stale)
  const status = request.status === 'pending' ? 'Menghubungkan' : request.status === 'failed' || !available ? 'Tidak tersedia' : stale ? 'Data lama (gagal memuat ulang)' : 'Sumber langsung'
  return { live: available && !stale, status, loaded: fetchedAt ? `Dimuat ${formatClock(fetchedAt)}` : 'Menunggu data' }
}

/**
 * The HUD chips as shown: hud.ts builds them (labels, values, pages); here "Gateway" reads "Gerbang" and the
 * next cron run is given the Indonesian way ("19 Des, 02.00") instead of the browser's US default.
 */
export function displayHud(items: HudItem[], dashboard: DashboardSnapshot | null | undefined): HudItem[] {
  const nextRun = dashboard?.calendar.availability === 'available' ? dashboard.calendar.nextRun : undefined
  return items.map((item) => {
    if (item.label === 'Gateway') return { ...item, label: 'Gerbang', title: 'Profil yang gerbang Hermes-nya berjalan (agent khusus CLI tidak butuh gerbang)' }
    if (item.label === 'Cron berikutnya' && nextRun) return { ...item, value: formatDayTime(nextRun) }
    return item
  })
}
