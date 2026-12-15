// TaskDetailDrawer (NAYA_REDESIGN_RULES.md §4.6–4.7): who may do what, which section comes first, and the
// words the drawer uses. Pure functions only; the components read these.
import { AUTO, memberLabel, PRESENCE_RANK, TEAMS, teamPic } from '../../../checklist-pic.ts'
import { POOL_LABEL, teamLabel } from '../../../format.ts'
import type { SelectOption } from '../../../components/ny-ui/index.ts'
import type { BadgeTone } from '../../../components/ny-ui/badge.tsx'
import type { Checklist, ChecklistItem, ChecklistStatus, Member, NayaPool, Task } from '../../../types.ts'
import { commentText } from '../../taskboard/task-labels.ts'

/* ---------- Words ---------- */

/** The tooltip of the read-only status in the rail (it replaces the footer that left the board in R-F2). */
export const STATUS_HINT = 'Status berpindah otomatis mengikuti progres AI dan keputusan review.'

/** An Employee without `can.review` cannot answer a blocked card (retry is refused): a calm note instead (G-04). */
export const WAITING_FOR_REVIEWER = 'Menunggu arahan PM/Admin'

export const COMMENTS_BANNER = 'Khusus manusia · Agent AI tidak membaca komentar ini'

export const REJECT_DONE = 'Ditolak. Alasan Anda tercatat untuk agent.'
export const RETRY_DONE = 'Tugas dikembalikan ke antrean. Agent akan mengerjakannya lagi.'
export const COMMENT_DONE = 'Komentar terkirim ke tim.'

/** What a decision said, as the legacy checklist told it (OUTCOME_TEXT, checklist.tsx:19-23). */
const OUTCOME_TEXT: Record<string, string> = {
  approve: 'Semua item Selesai. Kartu ditandai selesai.',
  changes: 'Feedback dikirim ke agent. Item kembali ke PIC sebagai versi berikutnya.',
  reject: 'Kartu ditolak. Alasan tercatat sebagai aturan kandidat untuk agent.',
}

/** The sentence after a decision on one item: the card's outcome when it moved, else just that it was saved. */
export function decisionMessage(outcome: string | undefined, status: ChecklistStatus): string {
  if (outcome && OUTCOME_TEXT[outcome]) return OUTCOME_TEXT[outcome]!
  return status === 'in_progress' ? 'Keputusan dibatalkan.' : 'Keputusan tersimpan. Kartu maju setelah semua item diputuskan.'
}

export const ITEM_STATUS_LABEL: Record<ChecklistStatus, string> = { in_progress: 'Menunggu keputusan', done: 'Selesai', feedback: 'Feedback', rejected: 'Ditolak' }
export const ITEM_STATUS_TONE: Record<ChecklistStatus, BadgeTone> = { in_progress: 'neutral', done: 'success', feedback: 'warning', rejected: 'danger' }

/** Feedback and Ditolak need a note (the API refuses without one). */
export const NOTE_FIELD: Record<'feedback' | 'rejected', string> = { feedback: 'Apa yang perlu diperbaiki? (wajib)', rejected: 'Alasan penolakan (wajib)' }

/** Hermes event kinds in words. The list is open (G-17), so an unknown kind falls back to the kind itself. */
const EVENT_LABEL: Record<string, string> = {
  created: 'Kartu dibuat', claimed: 'Diambil agent', started: 'Mulai dikerjakan', handoff: 'Diserahkan untuk review', blocked: 'Tertahan',
  completed: 'Selesai dikerjakan', retried: 'Dikembalikan ke antrean', rejected: 'Ditolak', archived: 'Diarsipkan',
}
export const eventLabel = (kind: string) => EVENT_LABEL[kind] ?? kind

const RUN_LABEL: Record<string, string> = { running: 'Sedang berjalan', finished: 'Selesai', completed: 'Selesai', blocked: 'Tertahan', failed: 'Gagal', crashed: 'Berhenti tiba-tiba', timed_out: 'Kehabisan waktu' }
export const runLabel = (value: string | undefined) => (value ? RUN_LABEL[value] ?? value : undefined)

/* ---------- Who may do what (UI guards; the API checks again) ---------- */

/** Tolak Kartu: a reviewer, on a card that is neither finished nor already blocked (ReviewPanel.tsx:53). */
export const canRejectCard = (canReview: boolean, status: string) => canReview && !['done', 'archived', 'blocked'].includes(status)

/** Jawab & Lanjutkan: a reviewer, on a blocked card (ReviewPanel.tsx:54). Anyone else sees WAITING_FOR_REVIEWER. */
export const canRetryCard = (canReview: boolean, status: string) => canReview && status === 'blocked'

/** Who may change a card's or an item's PIC, and the next team. */
export const mayAssign = (can: { review: boolean; instruct: boolean }) => can.review || can.instruct

/** Per-item decision (checklist.tsx:77): the item's PIC, anyone in the team on a team card's open items, or a reviewer. */
export function mayDecide(item: Pick<ChecklistItem, 'picEmployeeId'>, who: { employeeId: string | null | undefined; canReview: boolean; group: Checklist['group']; myPool: NayaPool | null | undefined }): boolean {
  if (who.canReview) return true
  if (who.employeeId && item.picEmployeeId === who.employeeId) return true
  return !item.picEmployeeId && Boolean(who.group) && who.group === who.myPool
}

/** After review: send the card on to design or development (checklist.tsx:89). */
export const canContinue = (checklist: Pick<Checklist, 'status' | 'continuesFrom' | 'next'>, assign: boolean) =>
  checklist.status === 'done' && assign && !checklist.continuesFrom && checklist.next?.step !== 'none'

/* ---------- Layout ---------- */

/** Review and done cards put the checklist and the result first and fold the instruction; others read the instruction first. */
export const reviewFirst = (status: string) => status === 'review' || status === 'done'

/** The instruction folds to two lines in review/done; worth a "Tampilkan semua" only when it is longer than that. */
export function instructionIsLong(body: string | undefined): boolean {
  const text = body?.trim() ?? ''
  return text.length > 140 || text.split('\n').length > 2
}

/** "0/8 selesai" while nothing is done, "3/8" in between, "8/8 · Semua item selesai" when all are (G-08). */
export function checklistProgress(items: Pick<ChecklistItem, 'status'>[]): { done: number; total: number; label: string } {
  const total = items.length
  const done = items.filter((item) => item.status === 'done').length
  const label = total > 0 && done === total ? `${total}/${total} · Semua item selesai` : done === 0 ? `${done}/${total} selesai` : `${done}/${total}`
  return { done, total, label }
}

/** What a blocked card is waiting on, in its last "BLOCKED:" note (the reason of a rejection, or the agent's question). */
export function blockedNote(comments: { body: string }[]): string | undefined {
  const last = [...comments].reverse().find((comment) => comment.body.startsWith('BLOCKED:'))
  return last ? commentText(last.body).trim() || undefined : undefined
}

/** `{board} / #{id}` for the breadcrumb. */
export const breadcrumbOf = (task: Pick<Task, 'board' | 'id'>) => `${task.board ?? 'default'} / ${task.id ? `#${task.id}` : 'tanpa id'}`

/** A related card by its title when the board knows it, else by its `#id`. */
export const relatedLabel = (id: string, titleOf?: (id: string) => string | undefined) => titleOf?.(id) ?? `#${id}`

/** The group of a card ("Semua Designer"), for the summary. */
export const groupLabel = (group: Checklist['group'] | undefined) => (group ? teamLabel(group) : undefined)

/* ---------- PIC options for a Radix Select ---------- */

/** Radix Select values cannot be ''; "nobody yet" travels as this word. */
export const NO_ONE = '__none'

/** One option per team member (grouped by team, the most available first), with "Otomatis" or "belum ada" on top. */
export function picSelectOptions(list: Member[], { autoPool, teams }: { autoPool?: NayaPool | null; teams?: boolean }): SelectOption[] {
  const sorted = (members: Member[]) => [...members].sort((a, b) => PRESENCE_RANK[a.presence] - PRESENCE_RANK[b.presence] || a.load - b.load || a.name.localeCompare(b.name))
  const options: SelectOption[] = [autoPool
    ? { value: AUTO, label: `Otomatis: ${POOL_LABEL[autoPool]} yang tersedia (prioritas santai)`, textValue: 'Otomatis' }
    : { value: NO_ONE, label: 'Belum ada', textValue: 'Belum ada' }]
  if (teams) for (const team of TEAMS) options.push({ value: teamPic(team), group: 'Satu tim', label: `${teamLabel(team)} (${list.filter((member) => member.pool === team).length} orang)`, textValue: teamLabel(team) })
  const pools: [string, Member[]][] = [...(['review', 'design', 'development'] as NayaPool[]).map((pool): [string, Member[]] => [POOL_LABEL[pool], list.filter((member) => member.pool === pool)]), ['Lainnya', list.filter((member) => !member.pool)]]
  for (const [name, members] of pools) for (const member of sorted(members)) options.push({ value: member.id, group: name, label: memberLabel(member), textValue: member.name })
  return options
}

/** The Select value for a PIC: nobody yet is "Otomatis" where there is an auto pool, else "Belum ada". */
export const picSelectValue = (pic: string | null | undefined, autoPool?: NayaPool | null) => pic ?? (autoPool ? AUTO : NO_ONE)

/** From a Select value back to what the API takes: null for auto / nobody. */
export const picFromSelect = (value: string) => (value === AUTO || value === NO_ONE ? null : value)

/** Who is on the card now, as one line: a person, a whole team, the auto pool, or nobody yet. */
export function picName(checklist: Pick<Checklist, 'pic' | 'group' | 'pool'>, people: Member[]): string | undefined {
  return people.find((person) => person.id === checklist.pic)?.name ?? (checklist.group ? teamLabel(checklist.group) : checklist.pool ? `otomatis (${POOL_LABEL[checklist.pool]} yang tersedia)` : undefined)
}
