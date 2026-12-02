import { formatDateTime } from '../../format.ts'
import type { Page } from '../../routes.ts'
import type { DashboardSnapshot, OfficeSnapshot, TeamSnapshot } from '../../types.ts'

export interface HudItem { label: string; value: string; tone?: 'warn' | 'bad'; page?: Page; title?: string }

/** The few numbers worth seeing at a glance, over the office like a game HUD. */
export function hudItems(office: OfficeSnapshot | undefined, dashboard: DashboardSnapshot | null | undefined, team: TeamSnapshot | undefined): HudItem[] {
  const summary = office?.summary ?? dashboard?.office
  const items: HudItem[] = []
  if (team && team.members.length > 0) {
    const count = (presence: string) => team.members.filter((member) => member.presence === presence).length
    const asleep = team.members.filter((member) => member.offShift).length
    items.push({ label: 'Tim hadir', value: `${team.members.length - count('absent')}/${team.members.length}`, title: `${count('working')} bekerja · ${count('standby')} standby · ${count('resting') - asleep} istirahat · ${asleep} tidur (shift malam) · ${count('absent')} belum standup` })
  }
  if (summary) {
    items.push({ label: 'Kru aktif', value: `${summary.active}/${summary.declared}`, title: `${summary.idle} santai · ${summary.offline} offline · ${summary.unknown} tidak diketahui` })
    items.push({ label: 'Gateway', value: `${summary.gatewaysReachable}/${summary.gatewaysDeclared}`, title: 'Profil yang gateway Hermes-nya berjalan (agent khusus CLI tidak butuh gateway)', page: 'Agents' })
  }
  if (!dashboard) return items
  const { tasks, calendar } = dashboard
  if (tasks.availability === 'available') {
    const open = Object.entries(tasks.byStatus).filter(([status]) => !['done', 'archived'].includes(status)).reduce((sum, [, count]) => sum + count, 0)
    items.push({ label: 'Tugas', value: `${tasks.byStatus.running ?? 0} dikerjakan · ${open} terbuka`, page: 'Task Board' })
  } else items.push({ label: 'Tugas', value: 'Tidak tersedia', tone: 'warn', page: 'Task Board' })
  if (calendar.availability === 'available') items.push({ label: 'Cron berikutnya', value: calendar.nextRun ? formatDateTime(calendar.nextRun) : '—', page: 'Calendar' })
  return items
}
