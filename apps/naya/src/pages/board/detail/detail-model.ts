// TaskDetailDrawer (NAYA_REDESIGN_RULES.md §4.6–4.7): who may do what, which section comes first, and the
// words the drawer uses. Pure functions only; the components read these.
import { AUTO, memberLabel, PRESENCE_RANK, TEAMS, teamPic } from '../../../checklist-pic.ts'
import { POOL_LABEL, taskStatusLabel, teamLabel } from '../../../format.ts'
import type { SelectOption } from '../../../components/ny-ui/index.ts'
import type { BadgeTone } from '../../../components/ny-ui/badge.tsx'
import type { Checklist, ChecklistItem, ChecklistStatus, Member, NayaPool, Task, TaskDetail } from '../../../types.ts'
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

/**
 * Why a checklist outside Review takes no decisions (shown under its items). An archived card is out of the
 * flow: its items stay readable, but nobody is working on a next version until it is restored.
 */
export function closedChecklistHint(status: string): string {
  if (status === 'done') return 'Kartu sudah selesai.'
  if (status === 'archived') return 'Kartu diarsipkan; checklist hanya bisa dibaca sampai kartu dipulihkan.'
  return 'AI sedang mengerjakan versi berikutnya; keputusan dibuka lagi saat kartu kembali ke Review.'
}

/** The hint of a checklist with no items yet; an archived card will not get one until it is restored. */
export function emptyChecklistHint(status: string): string {
  if (status === 'archived') return 'Kartu diarsipkan sebelum AI menyerahkan hasilnya, jadi belum ada checklist.'
  return 'Checklist muncul saat AI menyerahkan hasilnya (kolom Review). PIC kartu menerima pemberitahuan WhatsApp.'
}

/** Hermes event kinds in words. The list is open (G-17), so an unknown kind falls back to the kind itself. */
const EVENT_LABEL: Record<string, string> = {
  created: 'Kartu dibuat', claimed: 'Diambil agent', started: 'Mulai dikerjakan', handoff: 'Diserahkan untuk review', blocked: 'Tertahan',
  completed: 'Selesai dikerjakan', retried: 'Dikembalikan ke antrean', rejected: 'Ditolak', archived: 'Diarsipkan', unarchived: 'Dipulihkan',
  // Seen on real cards (Hermes v0.23.3): the dispatcher and the agent's process report each step.
  commented: 'Komentar ditambahkan', spawned: 'Agent dijalankan', owner_admitted: 'Diterima penjadwal', worker_bound: 'Agent terhubung ke kartu',
  worker_result: 'Proses agent selesai', worker_lost: 'Agent terputus', review_requested: 'Minta review', tip_scratch_workspace: 'Info: ruang kerja sementara',
  // What the bridge's own writes leave (kanban-write.ts: unblock, decompose) and the dispatcher's other steps.
  unblocked: 'Tidak lagi tertahan', decomposed: 'Dipecah jadi beberapa kartu', assigned: 'Ditugaskan ke agent', promoted: 'Siap dikerjakan',
  reclaimed: 'Diambil kembali dari agent', crashed: 'Agent berhenti tiba-tiba', timed_out: 'Kehabisan waktu',
}
/** Hermes tips (`tip_…`) are notes to the agent, in English: the label is all a person needs. */
const TIP_KIND = /^tip_/
export const eventLabel = (kind: string) => EVENT_LABEL[kind] ?? (TIP_KIND.test(kind) ? 'Info untuk agent' : kind)

const RUN_LABEL: Record<string, string> = { running: 'Sedang berjalan', finished: 'Selesai', completed: 'Selesai', blocked: 'Tertahan', failed: 'Gagal', crashed: 'Berhenti tiba-tiba', timed_out: 'Kehabisan waktu' }
export const runLabel = (value: string | undefined) => (value ? RUN_LABEL[value] ?? value : undefined)

/* ---------- Riwayat: an event's detail in words ---------- */

/**
 * What a payload key means; the agent keys read as the agent's name, and so do the "by" keys (an agent's code
 * becomes its name, a person's "Name (Role)" stays). Keys not listed show as `key: value`.
 */
const DETAIL_KEYS: { keys: string[]; label: string; read?: 'agent' | 'by' | 'status' | 'run' }[] = [
  { keys: ['profile', 'assignee', 'agent', 'implementer'], label: 'Agent', read: 'agent' },
  { keys: ['status'], label: 'Status', read: 'status' },
  { keys: ['outcome'], label: 'Hasil', read: 'run' },
  { keys: ['reason'], label: 'Alasan' },
  { keys: ['note', 'comment', 'message'], label: 'Catatan' },
  { keys: ['summary', 'result'], label: 'Ringkasan' },
  { keys: ['error'], label: 'Kesalahan' },
  { keys: ['by', 'actor', 'author', 'created_by'], label: 'Oleh', read: 'by' },
]
/** Event kinds whose detail is the agent itself: its name alone says it ("Diambil agent · Asisten Umum"). */
const AGENT_KINDS = new Set(['claimed', 'assigned'])
/**
 * Hermes bookkeeping that means nothing to a person: ids (run_id, task_id…), lengths (len, result_len), the
 * process and its lock (pid, lock, claim_lock, expires, birth, started_at…), the database and the workspace.
 */
const TECHNICAL_KEY = /(?:^|_)(?:id|ids|len|pid|lock|path|db|at|kind)$/i
const TECHNICAL_KEYS = new Set(['expires', 'birth', 'parents', 'children', 'skills', 'tenant', 'branch_name', 'source_status', 'recurrences'])
const technical = (key: string) => TECHNICAL_KEY.test(key) || TECHNICAL_KEYS.has(key)

type Plain = Record<string, unknown>
const isPlain = (value: unknown): value is Plain => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/**
 * The bridge sends an event's payload as JSON text, cut at 400 characters (`{"profile":"default"}`). Whole JSON
 * is parsed; a cut one is read pair by pair, a cut string ending in "…". Anything else is not an object.
 */
export function payloadObject(text: string): Plain | undefined {
  if (!text.trimStart().startsWith('{')) return undefined
  try {
    const parsed = JSON.parse(text) as unknown
    return isPlain(parsed) ? parsed : undefined
  } catch { /* cut by the bridge: read what is there */ }
  const pairs: Plain = {}
  for (const match of text.matchAll(/"([^"\\]+)"\s*:\s*(?:"((?:[^"\\]|\\.)*)("?)|(-?\d+(?:\.\d+)?|true|false|null))/g)) {
    const [, key, raw, closed, literal] = match
    if (raw === undefined) { pairs[key!] = JSON.parse(literal!) as unknown; continue }
    let value = raw
    try { value = JSON.parse(`"${raw}"`) as string } catch { /* a cut escape: keep it as written */ }
    pairs[key!] = closed ? value : `${value}…`
  }
  return Object.keys(pairs).length ? pairs : undefined
}

const shown = (value: unknown) => (typeof value === 'string' ? value.trim() : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '')

/**
 * The detail of a Riwayat event in plain Indonesian: a JSON payload becomes "Agent: Asisten Umum · Alasan: …"
 * (just the agent's name for a claim), plain text stays as it came. Hermes bookkeeping is left out, and so is an
 * exit code of 0; another one reads "Kode keluar: 1". Undefined when nothing in it is worth showing (the row is
 * then the event's label alone).
 */
export function eventDetailText(kind: string, detail: string | undefined, agentName: (id: string | undefined) => string): string | undefined {
  const text = detail?.trim()
  if (!text || TIP_KIND.test(kind)) return undefined
  const payload = payloadObject(text)
  if (!payload) return AGENT_KINDS.has(kind) ? agentName(text) : text
  const used = new Set<string>()
  const parts: string[] = []
  const add = (part: string) => { if (!parts.includes(part)) parts.push(part) }
  for (const { keys, label, read } of DETAIL_KEYS) {
    for (const key of keys) {
      const value = shown(payload[key])
      used.add(key)
      if (!value) continue
      const words = read === 'agent' || read === 'by' ? agentName(value) : read === 'status' ? taskStatusLabel(value) : read === 'run' ? runLabel(value) ?? value : value
      add(read === 'agent' && AGENT_KINDS.has(kind) ? words : `${label}: ${words}`)
    }
  }
  const from = shown(payload.from)
  const to = shown(payload.to)
  used.add('from').add('to').add('exit_code')
  if (from && to) add(`Dari ${taskStatusLabel(from)} ke ${taskStatusLabel(to)}`)
  else if (to) add(`Ke ${taskStatusLabel(to)}`)
  const exit = shown(payload.exit_code)
  if (exit && Number(exit) !== 0) add(`Kode keluar: ${exit}`)
  for (const [key, raw] of Object.entries(payload)) {
    const value = shown(raw)
    if (used.has(key) || technical(key) || !value) continue
    add(`${key}: ${value}`)
  }
  return parts.length ? parts.join(' · ') : undefined
}

/* ---------- Hasil Kerja: the agent's work, not the approval ---------- */

/** On approval the bridge completes the card with `--result "Disetujui oleh …"` (kanban-write.ts): a note, not the work. */
const APPROVAL_NOTE = /^Disetujui oleh\b/i
/** Naya Core's notes on how it split a card (mission-control.ts PLANNING_NOTE): not a deliverable. */
const PLANNING_NOTE = /^(Dipecah oleh Naya Core|Dikerjakan langsung oleh)/
/** People comment as "Name (Role)" (kanban-write.ts); agents by their code (mission-control.ts PERSON). */
const PERSON = /\([^)]*\)\s*$/
/** The detail cuts each comment at this many characters (mission-control.ts parseTaskDetail). */
export const COMMENT_PREVIEW_MAX = 4000

/** The agent's latest deliverable among the card's comments, by the bridge's own rule (parseDeliverable). */
export function agentDeliverable(comments: TaskDetail['comments']): TaskDetail['comments'][number] | undefined {
  return [...comments].reverse().find((comment) => comment.author && !PERSON.test(comment.author) && comment.body.trim() && !PLANNING_NOTE.test(comment.body) && !comment.body.startsWith('BLOCKED:'))
}

/**
 * What "Hasil Kerja" shows. `result` is Hermes's latest summary while the card is worked on and the reviewer's
 * approval sentence once it is done; the work itself is the agent's latest comment (what the download serves).
 * That comment wins when `result` is empty or only the approval, or when it says more than `result` does.
 */
export function resolveResult(detail: Pick<TaskDetail, 'result' | 'comments'> | null | undefined): { text: string; fromComment: boolean; truncated: boolean } | undefined {
  if (!detail) return undefined
  const raw = detail.result?.trim() ?? ''
  const result = APPROVAL_NOTE.test(raw) ? '' : raw
  const deliverable = agentDeliverable(detail.comments ?? [])
  const body = deliverable?.body.trim() ?? ''
  if (deliverable && body && body.length > result.length) return { text: body, fromComment: true, truncated: deliverable.body.length >= COMMENT_PREVIEW_MAX }
  return result ? { text: result, fromComment: false, truncated: false } : undefined
}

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
