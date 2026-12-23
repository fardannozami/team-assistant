import type { KanbanCard, KanbanGraph } from './hermes-files.js'
import { BOARD_SLUG, PROFILE_NAME, TASK_ID, redactLogLine, systemRun, type Run } from './mission-control.js'

// Adapted from Ruang (MIT, © yugienugraha) for Naya.
// Writes to the Hermes Kanban board on behalf of a signed-in person (daily's API passes the actor;
// it checks roles and keeps the audit log). Hermes Kanban is the source of
// truth; Naya maps the four review states of the Digdaya blueprint onto it:
//   In progress  todo / ready / running (agents claim and work)
//   Review       review (an agent called request-review)
//   Approved     complete --result "Disetujui oleh …"
//   Feedback     reopen-review --reason "…" (back to ready; the worker sees the note as a comment)
//   Rejected     block --kind needs_input "[Ditolak oleh …] …" (a review task is reopened first,
//                since Hermes cannot block a task in review)
//   Retry        unblock (a task held by a worker error or waiting for input goes back to work)
//   Re-review    done -> review through Hermes' own Python (its CLI cannot take a card out of done)
//   Arsipkan     comment + archive (a split card's unfinished subtasks go with it)
//   Pulihkan     archived -> the status it had, through Hermes' own Python (its CLI cannot)
//   Hapus        archive --rm of an archived or done card (a done card is archived first, and put back in
//                done if Hermes then fails to delete it), then the attachments Hermes leaves behind;
//                refused while another card still waits on it
// Every argument is passed to execFile (no shell); ids are validated, free text is bounded.

export const WRITE_TIMEOUT_MS = 30_000
export const MAX_TITLE = 200
export const MAX_TEXT = 4_000

export class WriteError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export interface Actor { name: string; role: string | null; id: string }

const author = (actor: Actor) => `${actor.name}${actor.role ? ` (${actor.role})` : ''}`.slice(0, 120)

function text(value: unknown, label: string, max: number, required: boolean): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) throw new WriteError(`${label} wajib diisi.`)
    return undefined
  }
  if (typeof value !== 'string') throw new WriteError(`${label} tidak valid.`)
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
  if (required && !cleaned) throw new WriteError(`${label} wajib diisi.`)
  if (cleaned.length > max) throw new WriteError(`${label} maksimal ${max} karakter.`)
  // A leading "-" would read as an option to Hermes' argument parser.
  return cleaned.replace(/^-+/, (dashes) => `‐`.repeat(dashes.length)) || undefined
}

export function taskId(value: unknown): string {
  if (typeof value !== 'string' || !TASK_ID.test(value)) throw new WriteError('Task tidak dikenal.', 404)
  return value
}

export function boardSlug(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !BOARD_SLUG.test(value)) throw new WriteError('Board tidak dikenal.')
  return value
}

const kanban = (board: string | undefined, ...args: string[]) => ['kanban', ...(board ? ['--board', board] : []), ...args]

/** Runs one write; the command log shows the action and task, never the free text. */
async function write(run: Run, board: string | undefined, args: string[], label: string): Promise<string> {
  return exec(run, 'hermes', kanban(board, ...args), `hermes kanban ${board ? `--board ${board} ` : ''}${label}`)
}

async function exec(run: Run, file: string, args: string[], logAs: string): Promise<string> {
  try {
    return await run(file, args, { timeoutMs: WRITE_TIMEOUT_MS, logAs })
  } catch (error) {
    const detail = error as { stdout?: string; stderr?: string }
    const reason = (detail.stderr?.trim() || detail.stdout?.trim())?.split('\n').pop()
    throw new WriteError(reason ? `Hermes menolak: ${redactLogLine(reason, 300)}` : 'Hermes tidak bisa menjalankan perintah ini.', 502)
  }
}

/**
 * Added to every instruction from Naya: the humans decide when work is done, so the agent ends
 * with a review request (Naya's "Menunggu review") instead of completing the task itself.
 */
export const REVIEW_NOTE = 'Instruksi dari tim lewat Naya. Hasil wajib direview manusia: setelah selesai dan dicek sendiri, akhiri dengan kanban_request_review (ringkasan + lampirkan file hasil), bukan kanban_complete. Jika dipecah jadi subtugas, tugas induk ini yang meminta review.'

export interface InstructionInput { title: unknown; body?: unknown; board?: unknown; assignee?: unknown; parent?: unknown; idempotencyKey?: unknown }

const IDEMPOTENCY_KEY = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/

/**
 * A new instruction for the AI team. Without an assignee it parks in triage, where claude-worker
 * decides whether to do it at once or split it into subtasks. It is the only splitter: Hermes'
 * own `kanban decompose` is never called, so a card cannot be split twice.
 */
export async function createInstruction(input: InstructionInput, actor: Actor, run: Run = systemRun): Promise<{ id: string; board?: string }> {
  const title = text(input.title, 'Judul', MAX_TITLE, true)!
  const body = text(input.body, 'Isi instruksi', MAX_TEXT, false)
  const board = boardSlug(input.board)
  let assignee: string | undefined
  if (input.assignee !== undefined && input.assignee !== null && input.assignee !== '') {
    if (typeof input.assignee !== 'string' || !PROFILE_NAME.test(input.assignee)) throw new WriteError('Agent tidak dikenal.')
    assignee = input.assignee
  }
  // A follow-up card (e.g. design after a reviewed proposal) waits on the card it continues.
  const parent = input.parent === undefined || input.parent === null || input.parent === '' ? undefined : taskId(input.parent)
  if (input.idempotencyKey !== undefined && (typeof input.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY.test(input.idempotencyKey))) throw new WriteError('Kunci idempotensi tidak valid.')
  const output = await write(run, board, [
    'create', title,
    '--body', body ? `${body}\n\n---\n${REVIEW_NOTE}` : REVIEW_NOTE,
    ...(assignee ? ['--assignee', assignee] : ['--triage']),
    ...(parent ? ['--parent', parent] : []),
    ...(typeof input.idempotencyKey === 'string' ? ['--idempotency-key', input.idempotencyKey] : []),
    '--created-by', author(actor),
    '--json',
  ], 'create')
  let id: unknown
  try {
    id = (JSON.parse(output) as { id?: unknown }).id
  } catch { /* checked below */ }
  if (typeof id !== 'string' || !TASK_ID.test(id)) throw new WriteError('Hermes tidak mengembalikan id task.', 502)
  return { id, ...(board ? { board } : {}) }
}

/** Hermes' bundled interpreter in the official image; set HERMES_PYTHON for another install. */
export const HERMES_PYTHON = process.env.HERMES_PYTHON || '/opt/hermes/.venv/bin/python'

/**
 * done -> review in one Hermes transaction, with a status event and a comment, so the dispatcher
 * never sees the card ready (the agent would redo it). Refused when another card already builds on
 * it: reopening would leave that card waiting on an unfinished parent. Written against Hermes
 * v0.23.3's kanban_db; check it when bumping the image. argv: task, board ('' = current), author, note.
 */
export const REREVIEW_SCRIPT = `import sys
from hermes_cli import kanban_db as kb, kanban_db_connect as kbc
task, board, author, note = sys.argv[1:5]
with kbc.connect_closing(board=board or None) as conn:
    with kb.write_txn(conn):
        row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task,)).fetchone()
        if row is None:
            sys.exit("Task tidak dikenal.")
        if row["status"] != "done":
            sys.exit("Hanya tugas yang sudah selesai yang bisa direview lagi.")
        child = conn.execute(
            "SELECT t.id FROM task_links l JOIN tasks t ON t.id = l.child_id "
            "WHERE l.parent_id = ? AND t.status != 'archived' LIMIT 1", (task,)).fetchone()
        if child is not None:
            sys.exit(f"Hasilnya sudah dipakai {child['id']}; tidak bisa direview lagi.")
        conn.execute(
            "UPDATE tasks SET status = 'review', claim_lock = NULL, claim_expires = NULL, worker_pid = NULL "
            "WHERE id = ? AND status = 'done'", (task,))
        kb._append_event(conn, task, "status", {"status": "review", "requested_status": "review", "source_status": "done"})
        kb.add_comment(conn, task, author, note)
print(f"Reopened {task} for review")
`

export type ReviewAction = 'approve' | 'changes' | 'reject' | 'comment' | 'retry' | 'rereview'

/** One review action on a task in the given status (from the cached board). */
export async function review(action: ReviewAction, id: string, status: string, note: unknown, board: string | undefined, actor: Actor, run: Run = systemRun): Promise<void> {
  const who = author(actor)
  switch (action) {
    case 'approve': {
      if (status !== 'review') throw new WriteError('Hanya task yang menunggu review yang bisa disetujui.', 409)
      const extra = text(note, 'Catatan', MAX_TEXT, false)
      await write(run, board, ['complete', id, '--result', `Disetujui oleh ${who}${extra ? `: ${extra}` : ''}`], `complete ${id}`)
      return
    }
    case 'changes': {
      if (status !== 'review') throw new WriteError('Revisi hanya untuk task yang menunggu review.', 409)
      const reason = text(note, 'Catatan revisi', MAX_TEXT, true)!
      await write(run, board, ['reopen-review', id, '--reason', `[Revisi dari ${who}] ${reason}`], `reopen-review ${id}`)
      return
    }
    case 'reject': {
      if (['done', 'archived', 'blocked'].includes(status)) throw new WriteError('Task ini sudah selesai atau diblokir.', 409)
      const reason = text(note, 'Alasan penolakan', MAX_TEXT, true)!
      if (status === 'review') await write(run, board, ['reopen-review', id], `reopen-review ${id}`)
      await write(run, board, ['block', id, '--kind', 'needs_input', `[Ditolak oleh ${who}] ${reason}`], `block ${id}`)
      return
    }
    case 'retry': {
      // A blocked task (a worker error, or waiting for input) goes back to work; a note is optional.
      if (status !== 'blocked') throw new WriteError('Hanya tugas yang tertahan yang bisa dicoba lagi.', 409)
      const extra = text(note, 'Catatan', MAX_TEXT, false)
      if (extra) await write(run, board, ['comment', id, `[Dicoba lagi oleh ${who}] ${extra}`, '--author', who], `comment ${id}`)
      await write(run, board, ['unblock', id], `unblock ${id}`)
      return
    }
    case 'rereview': {
      if (status !== 'done') throw new WriteError('Hanya tugas yang sudah selesai yang bisa direview lagi.', 409)
      const extra = text(note, 'Catatan', MAX_TEXT, false)
      // -I: nothing from the working directory (Hermes' data dir) is imported.
      await exec(run, HERMES_PYTHON, ['-I', '-c', REREVIEW_SCRIPT, id, board ?? '', who, `[Direview lagi oleh ${who}]${extra ? ` ${extra}` : ''}`], `hermes kanban ${board ? `--board ${board} ` : ''}rereview ${id}`)
      return
    }
    case 'comment': {
      const body = text(note, 'Komentar', MAX_TEXT, true)!
      await write(run, board, ['comment', id, body, '--author', who], `comment ${id}`)
      return
    }
  }
}

// ---------------------------------------------------------------------------
// Arsip: a card leaves the board without being lost; it can come back (Pulihkan) or, once archived,
// be deleted for good (Hapus). The scripts are written against Hermes v0.23.3; check them when
// bumping the image.

const RUNNING = 'Tunggu proses agent selesai sebelum mengarsipkan kartu ini.'
/** Statuses Naya keeps for an archived card; running comes back ready (its run ended with the archive). */
const ARCHIVED_FROM = ['triage', 'todo', 'ready', 'running', 'blocked', 'review', 'done', 'scheduled']

/** Runs one of Naya's pinned Python scripts; a refusal it marks "404 …" or "409 …" keeps that status. */
async function script(run: Run, args: string[], logAs: string): Promise<string> {
  try {
    // -I: nothing from the working directory (Hermes' data dir) is imported.
    return await run(HERMES_PYTHON, ['-I', '-c', ...args], { timeoutMs: WRITE_TIMEOUT_MS, logAs })
  } catch (error) {
    const detail = error as { stdout?: string; stderr?: string }
    const reason = (detail.stderr?.trim() || detail.stdout?.trim())?.split('\n').pop()?.trim()
    const refused = reason?.match(/^(404|409) (.+)$/)
    if (refused) throw new WriteError(refused[2]!, Number(refused[1]))
    throw new WriteError(reason ? `Hermes menolak: ${redactLogLine(reason, 300)}` : 'Hermes tidak bisa menjalankan perintah ini.', 502)
  }
}

/** Cards that wait on others go first, so archiving one never lets Hermes start another of the same set. */
export function archiveOrder(set: readonly string[], graph: KanbanGraph): string[] {
  const left = [...set]
  const order: string[] = []
  while (left.length) {
    const index = left.findIndex((id) => !(graph.children.get(id) ?? []).some((child) => child !== id && left.includes(child)))
    order.push(...left.splice(Math.max(index, 0), 1))
  }
  return order
}

export interface ArchiveInput { note?: unknown; cascade?: unknown }
/** Every card archived, with the status it had (Pulihkan brings it back to that). The card itself is first. */
export interface ArchiveResult { archived: { id: string; from: string }[] }

/**
 * Archives a card. A split card's unfinished subtasks (its parents not yet done) go with it, unless
 * `cascade` is false (a continued card: its parent is the finished card it continues). Refused while
 * an agent works on any of them, and while a card outside them still waits on one (todo): Hermes
 * counts an archived parent as finished and would start that card without its result.
 */
export async function archive(id: string, board: string | undefined, input: ArchiveInput, actor: Actor, graph: KanbanGraph, run: Run = systemRun): Promise<ArchiveResult> {
  const card = graph.cards.get(id)
  if (!card) throw new WriteError('Task tidak dikenal.', 404)
  if (card.status === 'archived') throw new WriteError('Kartu ini sudah diarsipkan.', 409)
  const note = text(input.note, 'Catatan', MAX_TEXT, false)
  const subtasks = input.cascade === false ? [] : (graph.parents.get(id) ?? []).filter((parent) => !['done', 'archived'].includes(graph.cards.get(parent)?.status ?? 'done'))
  const set = [id, ...subtasks]
  if (set.some((cardId) => graph.cards.get(cardId)?.status === 'running')) throw new WriteError(RUNNING, 409)
  for (const cardId of set) {
    const waiting = (graph.children.get(cardId) ?? []).map((child) => graph.cards.get(child)).find((child) => child && !set.includes(child.id) && child.status === 'todo')
    if (waiting) throw new WriteError(`"${waiting.title}" masih menunggu hasil ${cardId === id ? 'kartu ini' : `subtugas ${cardId}`}. Arsipkan "${waiting.title}" lebih dulu (subtugas yang belum selesai ikut diarsipkan), atau tunggu kartu ini selesai.`, 409)
  }
  const who = author(actor)
  const alongside = subtasks.length ? ` Subtugas yang belum selesai ikut diarsipkan: ${subtasks.join(', ')}.` : ''
  await write(run, board, ['comment', id, `[Diarsipkan oleh ${who}]${note ? ` ${note}` : ''}${alongside}`, '--author', who], `comment ${id}`)
  const order = archiveOrder(set, graph)
  await write(run, board, ['archive', ...order], `archive ${order.join(' ')}`)
  return { archived: set.map((cardId) => ({ id: cardId, from: graph.cards.get(cardId)!.status })) }
}

/** The statuses cards had when archived, as Naya kept them (`{ id: status }`); anything else is dropped. */
export function archivedFrom(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter((entry): entry is [string, string] => TASK_ID.test(entry[0]) && typeof entry[1] === 'string' && ARCHIVED_FROM.includes(entry[1]))
    .slice(0, 20))
}

/**
 * archived -> the status the card had, in one Hermes transaction, with an `unarchived` event and a
 * comment. argv: task, board ('' = current), author, note, and `{ id: status }` from Naya for the
 * card and the subtasks archived with it (only its archived parents among them come back). Running
 * comes back ready; without a kept status, done when it was completed, else ready; todo or ready
 * follow its parents. Refused (409) when a card waiting on its result is still archived and it
 * would go back to work: restoring that card brings its subtasks back.
 */
export const UNARCHIVE_SCRIPT = `import json, sys
from hermes_cli import kanban_db as kb, kanban_db_connect as kbc
task, board, author, note, wanted = sys.argv[1:6]
wanted = json.loads(wanted)
KEEP = ("triage", "todo", "ready", "blocked", "review", "done")
with kbc.connect_closing(board=board or None) as conn:
    with kb.write_txn(conn):
        row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task,)).fetchone()
        if row is None:
            sys.exit("404 Kartu sudah tidak ada.")
        if row["status"] != "archived":
            sys.exit("409 Kartu ini tidak sedang diarsipkan.")
        with_it = [r["id"] for r in conn.execute(
            "SELECT t.id FROM task_links l JOIN tasks t ON t.id = l.parent_id "
            "WHERE l.child_id = ? AND t.status = 'archived' ORDER BY t.created_at", (task,)) if r["id"] in wanted]
        def first(tid):
            origin = wanted.get(tid) or ""
            if origin == "running":
                return "ready"
            if origin in KEEP:
                return origin
            done = conn.execute("SELECT completed_at FROM tasks WHERE id = ?", (tid,)).fetchone()["completed_at"]
            return "done" if done else "ready"
        plan = {tid: first(tid) for tid in [task, *with_it]}
        if plan[task] != "done":
            # The card at the top (nothing archived waits on it) is the one to restore.
            child = conn.execute(
                "SELECT t.title FROM task_links l JOIN tasks t ON t.id = l.child_id "
                "WHERE l.parent_id = ? AND t.status = 'archived' ORDER BY EXISTS ("
                "SELECT 1 FROM task_links l2 JOIN tasks c ON c.id = l2.child_id "
                "WHERE l2.parent_id = t.id AND c.status = 'archived') LIMIT 1", (task,)).fetchone()
            if child is not None:
                title = " ".join(child["title"].split())
                sys.exit(f'409 "{title}" yang menunggu hasil kartu ini masih diarsipkan. Pulihkan kartu itu; subtugasnya ikut kembali.')
        for tid, status in plan.items():
            conn.execute("UPDATE tasks SET status = ?, claim_lock = NULL, claim_expires = NULL, worker_pid = NULL "
                         "WHERE id = ? AND status = 'archived'", (status, tid))
        for tid in plan:
            if plan[tid] in ("todo", "ready"):
                plan[tid] = "ready" if kb._parents_satisfied(conn, tid) else "todo"
                conn.execute("UPDATE tasks SET status = ? WHERE id = ?", (plan[tid], tid))
            kb._append_event(conn, tid, "unarchived", {"status": plan[tid]})
        kb.add_comment(conn, task, author, note)
        for tid in with_it:
            kb.add_comment(conn, tid, author, f"[Dipulihkan oleh {author}] Ikut dipulihkan bersama {task}.")
print(json.dumps({"restored": [{"id": tid, "status": status} for tid, status in plan.items()]}))
`

/** Restores an archived card (and the subtasks archived with it); returns each card and its status now. */
export async function unarchive(id: string, board: string | undefined, input: { note?: unknown; from?: unknown }, actor: Actor, run: Run = systemRun): Promise<{ restored: { id: string; status: string }[] }> {
  const note = text(input.note, 'Catatan', MAX_TEXT, false)
  const who = author(actor)
  const output = await script(run, [UNARCHIVE_SCRIPT, id, board ?? '', who, `[Dipulihkan oleh ${who}]${note ? ` ${note}` : ''}`, JSON.stringify(archivedFrom(input.from))], `hermes kanban ${board ? `--board ${board} ` : ''}unarchive ${id}`)
  let restored: unknown
  try {
    restored = (JSON.parse(output.trim().split('\n').pop() ?? '') as { restored?: unknown }).restored
  } catch { /* checked below */ }
  if (!Array.isArray(restored)) throw new WriteError('Hermes tidak mengembalikan hasil pemulihan.', 502)
  return {
    restored: restored.flatMap((item) => {
      const row = (item ?? {}) as { id?: unknown; status?: unknown }
      return typeof row.id === 'string' && TASK_ID.test(row.id) && typeof row.status === 'string' ? [{ id: row.id, status: row.status }] : []
    }),
  }
}

/**
 * The attachments `kanban archive --rm` leaves behind in Hermes v0.23.3: the task_attachments rows
 * and the card's folder under the board's attachments root. Only after the card is gone.
 * argv: task, board ('' = current).
 */
export const ATTACHMENTS_CLEANUP_SCRIPT = `import json, shutil, sys
from hermes_cli import kanban_db as kb, kanban_db_connect as kbc
task, board = sys.argv[1:3]
with kbc.connect_closing(board=board or None) as conn:
    with kb.write_txn(conn):
        if conn.execute("SELECT 1 FROM tasks WHERE id = ?", (task,)).fetchone() is not None:
            sys.exit("409 Kartu ini masih ada di Hermes.")
        rows = conn.execute("DELETE FROM task_attachments WHERE task_id = ?", (task,)).rowcount
folder = kb.task_attachments_dir(task, board=board or None)
found = folder.is_dir()
if found:
    shutil.rmtree(folder)
print(json.dumps({"rows": rows, "folder": found}))
`

/** Statuses in the words of Naya's board (apps/naya src/pages/taskboard/task-labels.ts). */
const STATUS_WORDS: Record<string, string> = {
  triage: 'Triase', todo: 'Antri', scheduled: 'Terjadwal', ready: 'Siap', running: 'Dikerjakan',
  blocked: 'Ditolak / tertahan', review: 'Menunggu review', done: 'Selesai', archived: 'Diarsipkan',
}
/** A refusal names this many cards, then says how many more there are. */
const NAMED = 3
const MAX_NAMED_TITLE = 80

/**
 * The cards still waiting on this one: its Hermes children that are neither done nor archived (a card
 * continuing it, or the split card a subtask belongs to). Deleting it would cut them off from its
 * result without a word: Hermes v0.23.3 drops the link and leaves their status as it was.
 */
export function activeChildren(id: string, graph: KanbanGraph): KanbanCard[] {
  return (graph.children.get(id) ?? []).flatMap((child) => {
    const card = child === id ? undefined : graph.cards.get(child)
    return card && !['done', 'archived'].includes(card.status) ? [card] : []
  })
}

function cardName(card: KanbanCard): string {
  const title = card.title.split(/\s+/).join(' ').trim()
  return `"${title.length > MAX_NAMED_TITLE ? `${title.slice(0, MAX_NAMED_TITLE - 1).trimEnd()}…` : title || card.id}"`
}

/** Why a card cannot be deleted yet, naming the cards that still use it. */
export function stillUsedText(cards: KanbanCard[]): string {
  const advice = 'Selesaikan atau arsipkan kartu tersebut terlebih dulu.'
  if (cards.length === 1) {
    const [card] = cards as [KanbanCard]
    return `Kartu tidak bisa dihapus karena masih dipakai oleh kartu aktif ${cardName(card)} (#${card.id}, ${STATUS_WORDS[card.status] ?? card.status}). ${advice}`
  }
  const named = cards.slice(0, NAMED).map((card) => `${cardName(card)} #${card.id}`)
  const more = cards.length > NAMED ? ` dan ${cards.length - NAMED} lainnya` : ''
  return `Kartu tidak bisa dihapus karena masih dipakai oleh ${cards.length} kartu aktif (${named.join(', ')}${more}). ${advice}`
}

/** The comment a done card keeps when Hermes failed to delete it and it was put back. */
export const DELETE_UNDONE_NOTE = '[Hapus dibatalkan] Hermes gagal menghapus kartu ini, jadi kartu dikembalikan ke Selesai.'

export interface RemoveResult { title: string; attachments: number | null; previousStatus: 'archived' | 'done' }

/**
 * Deletes a card for good, then the attachments Hermes leaves behind. An archived card goes with
 * `kanban archive --rm`. A done card has to be archived first (Hermes v0.23.3 deletes archived cards
 * only, and takes one or the other in a call); if the delete then fails it is put back in done
 * (Naya's restore script, which keeps its result and completion time), so it never sits in Arsip
 * unnoticed. Refused (409) while another card still waits on it, and for any other status. A failed
 * clean-up of the attachments does not undo the delete: it is logged for whoever looks after the server.
 */
export async function removeCard(id: string, board: string | undefined, graph: KanbanGraph, attachments: number | null, run: Run = systemRun): Promise<RemoveResult> {
  const card = graph.cards.get(id)
  if (!card) throw new WriteError('Kartu sudah tidak ada.', 404)
  if (card.status !== 'archived' && card.status !== 'done') throw new WriteError('Arsipkan kartu ini dulu sebelum menghapusnya.', 409)
  const waiting = activeChildren(id, graph)
  if (waiting.length) throw new WriteError(stillUsedText(waiting), 409)
  const scope = `hermes kanban ${board ? `--board ${board} ` : ''}`
  if (card.status === 'done') {
    await write(run, board, ['archive', id], `archive ${id}`)
    try {
      await write(run, board, ['archive', '--rm', id], `archive --rm ${id}`)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      try {
        await script(run, [UNARCHIVE_SCRIPT, id, board ?? '', 'Naya', DELETE_UNDONE_NOTE, JSON.stringify({ [id]: 'done' })], `${scope}unarchive ${id}`)
      } catch (undo) {
        console.error(`hermes-bridge: ${id} was archived to be deleted, but Hermes could neither delete nor restore it: ${undo instanceof Error ? undo.message : String(undo)}`)
        throw new WriteError(`Kartu belum terhapus dan sekarang ada di kolom Arsip (${reason}). Hapus lagi dari kolom Arsip, atau pulihkan.`, 502)
      }
      throw new WriteError(`Kartu belum terhapus dan tetap di kolom Selesai (${reason}). Coba lagi sebentar lagi.`, 502)
    }
  } else {
    await write(run, board, ['archive', '--rm', id], `archive --rm ${id}`)
  }
  // null: the count could not be read, so it is cleaned up anyway (nothing to clean is fine).
  if (attachments !== 0) {
    await script(run, [ATTACHMENTS_CLEANUP_SCRIPT, id, board ?? ''], `${scope}attachments-cleanup ${id}`)
      .catch((error: unknown) => console.warn(`hermes-bridge: attachments of deleted ${id} were left behind: ${error instanceof Error ? error.message : String(error)}`))
  }
  return { title: card.title, attachments, previousStatus: card.status }
}
