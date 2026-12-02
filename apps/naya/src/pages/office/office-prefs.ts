import type { Page } from '../../routes.ts'
import type { OfficeRoom, OfficeStation } from '../../types.ts'
import { stationBadge } from '../../team.ts'

export type OfficeView = '2d' | '3d'

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

/** 3D unless the viewer chose 2D before (or the browser has no WebGL, handled by the caller). */
export function storedView(): OfficeView {
  try { return window.localStorage.getItem('mc.officeView') === '2d' ? '2d' : '3d' } catch { return '3d' }
}

export type PanelTab = 'Crew' | 'Stats' | 'Activity'
export const PANEL_TABS: PanelTab[] = ['Crew', 'Stats', 'Activity']
/** Tab names shown to people; the ids above stay as stored in localStorage. */
export const PANEL_LABEL: Record<PanelTab, string> = { Crew: 'Kru', Stats: 'Statistik', Activity: 'Aktivitas' }

export function storedPanel(): PanelTab | undefined {
  try {
    const value = window.localStorage.getItem('mc.officePanel')
    return PANEL_TABS.find((tab) => tab === value)
  } catch { return undefined }
}

export const ROOMS: OfficeRoom[] = ['Workspace', 'Lounge']
/** Room names shown to people; the room values stay as the API sends them. */
const ROOM_LABEL: Record<OfficeRoom, string> = { Workspace: 'Ruang kerja', Lounge: 'Lounge' }
export const roomLabel = (room: OfficeRoom) => ROOM_LABEL[room] ?? room

export function officeStateLabel(station: OfficeStation): string {
  return stationBadge(station).label
}

/** The lead agent ("naya") when the person may chat with it, else the first agent they may. */
export function leadAgent(chat: readonly string[]): string | undefined {
  return chat.includes('naya') ? 'naya' : chat[0]
}

export type OverlayKind = 'tasks' | 'calendar' | 'usage' | 'chat'
export const OVERLAYS: Record<OverlayKind, { title: string; page?: Page }> = { tasks: { title: 'Papan tugas', page: 'Task Board' }, calendar: { title: 'Kalender', page: 'Calendar' }, usage: { title: 'Pemakaian token', page: 'Usage' }, chat: { title: 'Tanya Naya' } }
