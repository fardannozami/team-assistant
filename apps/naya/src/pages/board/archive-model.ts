// Arsip on Papan Tugas (KANBAN_ARCHIVE_DELETE): the fifth column right of Selesai, who may archive, restore
// and delete, and the words used for it. Pure functions plus the one DELETE request; the components read these.
// access.ts and types.ts stay as they are: what the API added (`can.archive`, `can.delete`, `boards[].archived`,
// the archived list) is typed here.
import { apiFetch } from '../../api.ts'
import type { Me } from '../../access.ts'
import { formatDateTime, formatRelative } from '../../format.ts'
import { describeFailure } from '../../request-state.ts'
import type { KanbanBoard, Source, Task } from '../../types.ts'
import { statusLabel } from '../taskboard/task-labels.ts'
import { matchesQuery, priorityLine, type BoardColumn, type BoardFilters } from './board-model.ts'

/* ---------- What the API sends ---------- */

/** A board as `GET /api/tasks` sends it now: `archived` counts the archived cards this person may open. */
export type ArchiveBoard = KanbanBoard & { archived?: number }

/** An archived card (`GET /api/tasks/archived`): when, by whom, and from which status, as daily kept it. */
export type ArchivedTask = Task & { archivedAt?: string; archivedBy?: string | null; archivedFrom?: string | null }
export interface ArchivedSnapshot { tasks: Source<ArchivedTask[]>; fetchedAt?: string }

/* ---------- Who may do what (the API checks again) ---------- */

/** Arsipkan and Pulihkan (Owner, Admin, PM), Hapus (Owner, Admin): the capability flags `GET /api/me` sends. */
export interface ArchiveCan { archive: boolean; delete: boolean }

export function archiveCan(me: Pick<Me, 'can'> | null | undefined): ArchiveCan {
  const can = me?.can as (Me['can'] & Partial<ArchiveCan>) | undefined
  return { archive: can?.archive === true, delete: can?.delete === true }
}

/**
 * Hapus: an archived card, or a done one straight from Selesai (it never passes through Arsip). The bridge still
 * refuses (409, naming the card) while another card waits on it: a continuation or a split card not finished yet.
 */
export const mayDelete = (status: string, can: ArchiveCan) => can.delete && (status === 'archived' || status === 'done')

/* ---------- The column ---------- */

export const ARCHIVE_COLUMN = { index: 4, id: 'archived', label: 'Arsip' } as const

/** The cards the API sends at most (the bridge's MAX_ARCHIVED), most recently archived first. */
export const ARCHIVE_LIMIT = 200

/**
 * The counter of the folded column: archived cards on the boards in view. Undefined when the API does not say
 * (an older bridge); the column then reads just "Arsip" until its list is loaded.
 */
export function archiveCount(boards: ArchiveBoard[], board: string): number | undefined {
  const counted = boards.filter((item) => (board === 'all' || item.slug === board) && typeof item.archived === 'number')
  return counted.length ? counted.reduce((sum, item) => sum + item.archived!, 0) : undefined
}

/**
 * The open column: the archived cards of the board in view that match the search. PIC, status and "PIC Saya"
 * do not apply (an archived card has no place in the flow, and the board's summaries leave it out).
 * `total`: the cards loaded for the board in view; before they are (`loaded` false), or when the list stopped at
 * ARCHIVE_LIMIT, the API's counter.
 */
export function archiveView(tasks: ArchivedTask[], filters: Pick<BoardFilters, 'board' | 'query'>, count: number | undefined, loaded: boolean): BoardColumn & { filtered: boolean } {
  const scoped = tasks.filter((task) => filters.board === 'all' || (task.board ?? 'default') === filters.board)
  const capped = tasks.length >= ARCHIVE_LIMIT
  return {
    ...ARCHIVE_COLUMN,
    total: !loaded ? count ?? 0 : capped ? Math.max(count ?? 0, scoped.length) : scoped.length,
    tasks: scoped.filter((task) => matchesQuery(task, filters.query)),
    filtered: Boolean(filters.query.trim()),
  }
}

/** "Arsip (3)" on the folded column and its toggle; "Arsip" while the count is unknown. */
export const archiveTitle = (count: number | undefined) => (count === undefined ? ARCHIVE_COLUMN.label : `${ARCHIVE_COLUMN.label} (${count})`)

export const ARCHIVE_EMPTY = 'Belum ada kartu yang diarsipkan.'
export const ARCHIVE_NO_MATCH = 'Tidak ada kartu arsip yang cocok dengan pencarian.'
export const ARCHIVE_LOADING = 'Memuat kartu arsip…'

/* ---------- Open or folded, remembered on this device ---------- */

/** Its own key: never one of Kantor's `mc.*` keys. Folded unless the person opened it before. */
export const ARCHIVE_OPEN_KEY = 'naya.board.archiveOpen'

export function readArchiveOpen(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): boolean {
  try { return storage?.getItem(ARCHIVE_OPEN_KEY) === '1' } catch { return false }
}

export function writeArchiveOpen(open: boolean, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try { storage?.setItem(ARCHIVE_OPEN_KEY, open ? '1' : '0') } catch { /* private mode: it stays open for this visit only */ }
}

/* ---------- What an archived card says ---------- */

/** "Dari Review" (the status Pulihkan gives back), when daily knows it. */
export const archivedFromText = (from: string | null | undefined) => (from ? `Dari ${statusLabel(from)}` : undefined)

/** "Diarsipkan 2 hari lalu oleh Raka Pratama"; the exact time goes in the tooltip. */
export function archivedWhen(task: Pick<ArchivedTask, 'archivedAt' | 'archivedBy'>, now = Date.now()): { text: string; title?: string } {
  const when = task.archivedAt ? ` ${formatRelative(task.archivedAt, now)}` : ''
  const by = task.archivedBy ? ` oleh ${task.archivedBy}` : ''
  return { text: `Diarsipkan${when}`, ...(task.archivedAt || by ? { title: `Diarsipkan${task.archivedAt ? ` ${formatDateTime(task.archivedAt)}` : ''}${by}` } : {}) }
}

/** What a screen reader hears for an archived card (its button's aria-label). */
export function archivedAriaLabel(task: ArchivedTask, board?: string | null, now = Date.now()): string {
  const priority = priorityLine(task.priority)
  return [
    task.title,
    board && `Board ${board}`,
    archivedWhen(task, now).text + (task.archivedBy ? ` oleh ${task.archivedBy}` : ''),
    archivedFromText(task.archivedFrom),
    priority.level !== 'none' && priority.label,
    task.private && 'Kartu privat',
    'Buka detail tugas.',
  ].filter(Boolean).join('. ')
}

/* ---------- The drawer's actions ---------- */

export const ARCHIVE_LABEL = 'Arsipkan'
export const RESTORE_LABEL = 'Pulihkan'
export const DELETE_LABEL = 'Hapus'

/** A card in review asks first: its checklist stops waiting on anyone while it is archived. */
export const ARCHIVE_REVIEW_TITLE = 'Arsipkan kartu yang sedang direview?'
export const ARCHIVE_REVIEW_DESCRIPTION = 'Item checklist yang belum diputuskan berhenti menunggu PIC. Kartu bisa dipulihkan dari kolom Arsip.'

export const archiveDoneText = (archived: number) =>
  `Kartu diarsipkan.${archived > 1 ? ` ${archived - 1} subtugas yang belum selesai ikut diarsipkan.` : ''} Pulihkan kapan saja dari kolom Arsip.`
export const restoreDoneText = (restored: number) =>
  `Kartu dipulihkan ke papan.${restored > 1 ? ` ${restored - 1} subtugas ikut dipulihkan.` : ''}`

/**
 * The red confirmation: a short question, one sentence on why there is no way back (for a done card, also that
 * it skips Arsip), then the card itself (status + title) and what goes with it from Hermes and Naya.
 */
export const DELETE_TITLE = 'Hapus kartu ini permanen?'
export const DELETE_DESCRIPTION = 'Kartu ini dihapus permanen dan tidak bisa dipulihkan.'
export const DELETE_DONE_DESCRIPTION = 'Kartu Selesai ini langsung dihapus tanpa masuk ke kolom Arsip, jadi tidak bisa dipulihkan.'
export const deleteDescription = (status: string) => (status === 'done' ? DELETE_DONE_DESCRIPTION : DELETE_DESCRIPTION)
export const DELETE_GONE_LABEL = 'Ikut terhapus dari Hermes dan Naya'
export const DELETE_GONE = ['Hasil kerja agent', 'Catatan', 'Checklist', 'Komentar tim', 'Lampiran'] as const
export const DELETE_CONFIRM = 'Hapus permanen'
export const deleteDoneText = (title: string) => `Kartu "${title}" dihapus permanen.`

/**
 * Where focus goes once a card is deleted from a list (Selesai, Tugas Saya): the card after it, else the one
 * before; the first one when it was not in the list. Undefined when nothing is left.
 */
export function keyAfterDelete(keys: string[], gone: string): string | undefined {
  const at = keys.indexOf(gone)
  const rest = keys.filter((key) => key !== gone)
  return at === -1 ? rest[0] : rest[at] ?? rest[at - 1]
}

/** An archived card is read only: no PIC, plan, decision or comment changes until it is restored. */
export const ARCHIVED_NOTE = 'Kartu ini diarsipkan dan hanya bisa dibaca. Pulihkan untuk mengubahnya lagi.'

/** `DELETE /api/tasks/:id?board=` (apiPost only posts). */
export async function deleteCard(id: string, board: string | undefined, request: typeof fetch = apiFetch): Promise<{ ok: true; data: { ok: true } } | { ok: false; message: string; status?: number }> {
  try {
    const response = await request(`/api/tasks/${encodeURIComponent(id)}${board ? `?board=${encodeURIComponent(board)}` : ''}`, { method: 'DELETE' })
    const data = await response.json().catch(() => undefined) as ({ ok: true } & { error?: string }) | undefined
    if (!response.ok || !data) return { ok: false, status: response.status, message: data?.error ?? describeFailure(response.status) }
    return { ok: true, data }
  } catch {
    return { ok: false, message: 'API daily tidak bisa dihubungi.' }
  }
}
