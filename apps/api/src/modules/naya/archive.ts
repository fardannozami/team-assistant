import { createDbClient, nayaCards, nayaChecklistItems, nayaDiscussions, nayaTeamComments, users } from "@repo/database";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { HttpError } from "../../lib/http-error.js";
import { bridge, type Actor, type ArchivedSnapshot } from "./bridge.js";
import { boardOf } from "./checklist.js";

// Arsip on the Hermes Kanban: Arsipkan and Pulihkan (Owner/Admin/PM), Hapus (Owner/Admin). Hermes
// keeps the card as `archived` but not the status it had, so its naya_cards row keeps when, by
// whom and from which status, which Pulihkan gives back. Hapus takes an archived card, or a done one
// straight from Selesai (the bridge refuses either while another card still waits on it), and is for
// good: its rows here go too, and audit_logs keeps who deleted which card and from which status.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

export const GONE = "Kartu sudah tidak ada.";
const UNKNOWN_BOARD = "Board tidak dikenal.";

const cardKey = (workspaceId: string, board: string, taskId: string) =>
  and(eq(nayaCards.workspaceId, workspaceId), eq(nayaCards.board, board), eq(nayaCards.taskId, taskId));

/** Hermes has no such card (as opposed to no such board). */
const isGone = (error: unknown) => error instanceof HttpError && error.status === 404 && error.message !== UNKNOWN_BOARD;

/** A card Hermes no longer has reads the same whichever write found out. */
async function known<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    throw isGone(error) ? new HttpError(404, GONE) : error;
  }
}

/**
 * Archives a card, with the unfinished parts of a split card (Hermes' parents of the root) along.
 * A continuation card waits on the reviewed card it continues, which stays where it is.
 */
export async function archiveCard(workspaceId: string, id: string, input: { board?: string; note?: string }, actor: Actor) {
  const board = boardOf(input.board);
  const [row] = await db.select({ continuesFrom: nayaCards.continuesFrom }).from(nayaCards).where(cardKey(workspaceId, board, id)).limit(1);
  const result = await known(bridge.archive(id, { board: input.board, note: input.note, cascade: !row?.continuesFrom }, actor));
  // One moment for the card and the parts that went with it: Pulihkan finds them by it.
  const now = new Date();
  if (result.archived.length) {
    await db
      .insert(nayaCards)
      .values(result.archived.map((card) => ({ workspaceId, board, taskId: card.id, archivedAt: now, archivedBy: actor.id, archivedFrom: card.from, updatedAt: now })))
      .onConflictDoUpdate({
        target: [nayaCards.workspaceId, nayaCards.board, nayaCards.taskId],
        set: { archivedAt: now, archivedBy: actor.id, archivedFrom: sql`excluded.archived_from`, updatedAt: now },
      });
  }
  return result;
}

/** Brings an archived card back to the status it had, with the parts archived along with it. */
export async function unarchiveCard(workspaceId: string, id: string, input: { board?: string; note?: string }, actor: Actor) {
  const board = boardOf(input.board);
  const [row] = await db.select({ archivedAt: nayaCards.archivedAt }).from(nayaCards).where(cardKey(workspaceId, board, id)).limit(1);
  const from: Record<string, string> = {};
  if (row?.archivedAt) {
    // The bridge only takes along those of them that are still waited on by this card.
    const together = await db
      .select({ taskId: nayaCards.taskId, from: nayaCards.archivedFrom })
      .from(nayaCards)
      .where(and(eq(nayaCards.workspaceId, workspaceId), eq(nayaCards.board, board), eq(nayaCards.archivedAt, row.archivedAt)));
    for (const card of together) if (card.from) from[card.taskId] = card.from;
  }
  const result = await known(bridge.unarchive(id, { board: input.board, note: input.note, from }, actor));
  if (result.restoredIds.length) {
    await db
      .update(nayaCards)
      .set({ archivedAt: null, archivedBy: null, archivedFrom: null, updatedAt: new Date() })
      .where(and(eq(nayaCards.workspaceId, workspaceId), eq(nayaCards.board, board), inArray(nayaCards.taskId, result.restoredIds)));
  }
  return result;
}

/** What Naya keeps of a card besides Hermes: its row, checklist, team comments and links to it. */
async function forget(workspaceId: string, board: string, id: string) {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.delete(nayaChecklistItems).where(and(eq(nayaChecklistItems.workspaceId, workspaceId), eq(nayaChecklistItems.board, board), eq(nayaChecklistItems.taskId, id)));
    await tx.delete(nayaTeamComments).where(and(eq(nayaTeamComments.workspaceId, workspaceId), eq(nayaTeamComments.board, board), eq(nayaTeamComments.taskId, id)));
    // A WhatsApp discussion that became this card stays, without the card.
    await tx
      .update(nayaDiscussions)
      .set({ taskId: null, updatedAt: now })
      .where(and(eq(nayaDiscussions.workspaceId, workspaceId), or(eq(nayaDiscussions.board, board), isNull(nayaDiscussions.board)), eq(nayaDiscussions.taskId, id)));
    // A split card's item that checked this subtask's result stays, read as the card's own (no sub-card to open).
    await tx
      .update(nayaChecklistItems)
      .set({ sourceTaskId: null, updatedAt: now })
      .where(and(eq(nayaChecklistItems.workspaceId, workspaceId), eq(nayaChecklistItems.board, board), eq(nayaChecklistItems.sourceTaskId, id)));
    // The card it continued may be continued again.
    await tx
      .update(nayaCards)
      .set({ continuedTo: null, continuedStep: null, updatedAt: now })
      .where(and(eq(nayaCards.workspaceId, workspaceId), eq(nayaCards.board, board), eq(nayaCards.continuedTo, id)));
    await tx.delete(nayaCards).where(cardKey(workspaceId, board, id));
  });
}

/** Deletes an archived or done card for good, in Hermes and here. */
export async function deleteCard(workspaceId: string, id: string, board: string | undefined) {
  const key = boardOf(board);
  let removed: Awaited<ReturnType<typeof bridge.remove>>;
  try {
    removed = await bridge.remove(id, board);
  } catch (error) {
    if (!isGone(error)) throw error;
    // Gone from Hermes already (deleted there before its rows here went, e.g. a clean-up that failed
    // half way): whatever Naya still keeps of it goes now. An id it never had stays a plain 404.
    const [row] = await db.select({ id: nayaCards.id }).from(nayaCards).where(cardKey(workspaceId, key, id)).limit(1);
    if (row) await forget(workspaceId, key, id);
    throw new HttpError(404, GONE);
  }
  await forget(workspaceId, key, id);
  return removed;
}

/**
 * The Arsip column: archived cards (those `own` lets the person see, null for all), with who
 * archived each and from which status as daily kept it.
 */
export async function archivedCards(workspaceId: string, own: Set<string> | null, board: string | undefined, limit: number | undefined) {
  const snapshot = await bridge.archived(board, limit);
  if (!snapshot.tasks || snapshot.tasks.availability !== "available") return snapshot;
  const cards = own ? snapshot.tasks.data.filter((task) => task.id && own.has(`${boardOf(task.board)}:${task.id}`)) : snapshot.tasks.data;
  const ids = [...new Set(cards.map((task) => task.id).filter((id): id is string => !!id))];
  const rows = ids.length
    ? await db
        .select({ board: nayaCards.board, taskId: nayaCards.taskId, archivedBy: users.name, archivedFrom: nayaCards.archivedFrom })
        .from(nayaCards)
        .leftJoin(users, eq(users.id, nayaCards.archivedBy))
        .where(and(eq(nayaCards.workspaceId, workspaceId), inArray(nayaCards.taskId, ids), isNotNull(nayaCards.archivedAt)))
    : [];
  const kept = new Map(rows.map((row) => [`${row.board}:${row.taskId}`, row]));
  const data = cards.map((task) => {
    const row = kept.get(`${boardOf(task.board)}:${task.id}`);
    return { ...task, archivedBy: row?.archivedBy ?? null, archivedFrom: row?.archivedFrom ?? null };
  });
  return { ...snapshot, tasks: { ...snapshot.tasks, data } } satisfies ArchivedSnapshot;
}

/** Per board, how many archived cards someone who only sees `own` may see: the Arsip counter. */
export async function archivedCounts(workspaceId: string, own: Set<string>): Promise<Map<string, number>> {
  const ids = [...new Set([...own].map((key) => key.slice(key.indexOf(":") + 1)))];
  const counts = new Map<string, number>();
  if (!ids.length) return counts;
  const rows = await db
    .select({ board: nayaCards.board, taskId: nayaCards.taskId })
    .from(nayaCards)
    .where(and(eq(nayaCards.workspaceId, workspaceId), inArray(nayaCards.taskId, ids), isNotNull(nayaCards.archivedAt)));
  for (const row of rows) if (own.has(`${row.board}:${row.taskId}`)) counts.set(row.board, (counts.get(row.board) ?? 0) + 1);
  return counts;
}
