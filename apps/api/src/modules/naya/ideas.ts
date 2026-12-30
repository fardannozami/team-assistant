import { Hono, type Context } from "hono";
import { nayaIdeaAnswerSchema, nayaIdeaSchema, nayaSees, type NayaIdeaInput } from "@repo/shared";
import { createDbClient, nayaIdeaChecks, users } from "@repo/database";
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";
import { notifyIdeaOutcome } from "./idea-notice.js";

// Cek Laku: Owner, Admin and PM put in an idea and its target market; claude-worker/discuss.py on the
// host long-polls /next with the internal token, has Claude Code hold a marketing council (the
// marketing-council skill) on it, and posts the outcome to /:id/answer. CEK LAKU over WhatsApp
// (discussions.ts) puts its ideas in the same queue; idea-notice.ts tells the sender how it ended.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

/** Queued + running per workspace: each is several minutes of Claude. */
const MAX_PENDING = 5;
/** A check running longer than this was left by a daemon that died (it gives up at 15 min itself). */
const STALE_RUN_MS = 20 * 60_000;
const MAX_WAIT_MS = 8_000;
const POLL_MS = 2_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const ideasApi = new Hono();

const canUse = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), "ideas")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};
const internalOnly = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (getActorRole(c) !== "internal") throw new HttpError(403, "Hanya untuk claude-worker.");
  await next();
};
/**
 * Fails the checks a dead daemon left running. Runs on people's requests too, not only on the daemon's
 * poll: with the daemon gone for good, a check would otherwise stay running, beyond retry and delete.
 */
async function failStale(workspaceId: string) {
  const failed = await db
    .update(nayaIdeaChecks)
    .set({ status: "failed", error: "Claude berhenti sebelum selesai. Klik Cek ulang.", finishedAt: new Date() })
    .where(and(eq(nayaIdeaChecks.workspaceId, workspaceId), eq(nayaIdeaChecks.status, "running"), lt(nayaIdeaChecks.startedAt, new Date(Date.now() - STALE_RUN_MS))))
    .returning({ id: nayaIdeaChecks.id });
  for (const { id } of failed) notifyIdeaOutcome(id);
}
const sweep = async (c: Context<any, string>, next: () => Promise<void>) => {
  await failStale(getWorkspaceId(c));
  await next();
};
const people = [requireRole(), canUse, sweep] as const;
const daemon = [requireInternalOrRole(), internalOnly] as const;

async function findCheck(c: Context) {
  const id = c.req.param("id") ?? "";
  const [row] = UUID.test(id)
    ? await db.select().from(nayaIdeaChecks).where(and(eq(nayaIdeaChecks.workspaceId, getWorkspaceId(c)), eq(nayaIdeaChecks.id, id))).limit(1)
    : [];
  if (!row) throw new HttpError(404, "Cek tidak ditemukan.");
  return row;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Runs `write` unless the workspace already has its fill of waiting checks. */
async function withinQueue(workspaceId: string, write: (tx: Tx) => Promise<void>) {
  await db.transaction(async (tx) => {
    // Serializes count + write per workspace, so concurrent requests cannot pass the cap together.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`naya-idea:${workspaceId}`}))`);
    const [pending] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(nayaIdeaChecks)
      .where(and(eq(nayaIdeaChecks.workspaceId, workspaceId), inArray(nayaIdeaChecks.status, ["queued", "running"])));
    if ((pending?.count ?? 0) >= MAX_PENDING) throw new HttpError(409, `Sudah ada ${MAX_PENDING} ide dalam antrean. Tunggu sampai ada yang selesai.`);
    await write(tx);
  });
}

/** Queues an idea; `alongside` writes in the same transaction. Throws HttpError 409 when the queue is full. */
export async function createIdeaCheck(workspaceId: string, actorId: string | null, input: NayaIdeaInput, alongside?: (tx: Tx, id: string) => Promise<void>): Promise<string> {
  const id = crypto.randomUUID();
  await withinQueue(workspaceId, async (tx) => {
    await tx.insert(nayaIdeaChecks).values({ id, workspaceId, ...input, createdBy: actorId });
    await alongside?.(tx, id);
  });
  await audit(workspaceId, actorId, "naya.idea.create", "naya_idea_check", id);
  return id;
}

/* ---------- claude-worker/discuss.py (x-internal-token + x-workspace-id) ---------- */

async function claim(workspaceId: string) {
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: nayaIdeaChecks.id })
      .from(nayaIdeaChecks)
      .where(and(eq(nayaIdeaChecks.workspaceId, workspaceId), eq(nayaIdeaChecks.status, "queued")))
      .orderBy(asc(nayaIdeaChecks.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [claimed] = await tx
      .update(nayaIdeaChecks)
      .set({ status: "running", startedAt: new Date() })
      .where(eq(nayaIdeaChecks.id, next.id))
      .returning({ id: nayaIdeaChecks.id, idea: nayaIdeaChecks.idea, target: nayaIdeaChecks.target });
    return claimed ?? null;
  });
}

/** The oldest queued check, now running; held open up to `wait` seconds (at most 8). Before "/:id". */
ideasApi.get("/next", ...daemon, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const until = Date.now() + Math.min(Math.max(Number(c.req.query("wait")) || 0, 0) * 1000, MAX_WAIT_MS);
  // A daemon that restarts mid-poll leaves the request behind; a check claimed for it would run nowhere.
  const { signal } = c.req.raw;
  await failStale(workspaceId);
  for (;;) {
    if (signal.aborted) return c.json({ check: null });
    const check = await claim(workspaceId);
    if (check && signal.aborted) {
      await db.update(nayaIdeaChecks).set({ status: "queued", startedAt: null }).where(and(eq(nayaIdeaChecks.id, check.id), eq(nayaIdeaChecks.status, "running")));
      return c.json({ check: null });
    }
    const left = until - Date.now();
    if (check || left <= 0) return c.json({ check });
    await new Promise((resolve) => setTimeout(resolve, Math.min(left, POLL_MS)));
  }
});

ideasApi.post("/:id/answer", ...daemon, async (c) => {
  const row = await findCheck(c);
  const answer = parseWith(nayaIdeaAnswerSchema, await c.req.json());
  const values = answer.status === "failed"
    ? { status: "failed", error: answer.error }
    : { status: "done", error: null, score: answer.score, criteria: answer.criteria, summary: answer.summary, advisors: answer.advisors, report: answer.report };
  const saved = await db
    .update(nayaIdeaChecks)
    .set({ ...values, finishedAt: new Date() })
    .where(and(eq(nayaIdeaChecks.id, row.id), eq(nayaIdeaChecks.status, "running")))
    .returning({ id: nayaIdeaChecks.id });
  if (!saved.length) throw new HttpError(409, "Cek ini tidak sedang berjalan.");
  await audit(row.workspaceId, null, `naya.idea.${answer.status}`, "naya_idea_check", row.id);
  notifyIdeaOutcome(row.id);
  return c.json({ ok: true });
});

/* ---------- Owner, Admin and PM ---------- */

ideasApi.get("/", ...people, async (c) => {
  const checks = await db
    .select({
      id: nayaIdeaChecks.id,
      idea: sql<string>`left(${nayaIdeaChecks.idea}, 300)`,
      target: sql<string>`left(${nayaIdeaChecks.target}, 200)`,
      status: nayaIdeaChecks.status,
      error: nayaIdeaChecks.error,
      score: nayaIdeaChecks.score,
      createdAt: nayaIdeaChecks.createdAt,
      createdBy: users.name,
    })
    .from(nayaIdeaChecks)
    .leftJoin(users, eq(users.id, nayaIdeaChecks.createdBy))
    .where(eq(nayaIdeaChecks.workspaceId, getWorkspaceId(c)))
    .orderBy(desc(nayaIdeaChecks.createdAt))
    .limit(200);
  return c.json({ checks, fetchedAt: new Date().toISOString() });
});

ideasApi.post("/", ...people, async (c) => {
  const input = parseWith(nayaIdeaSchema, await c.req.json());
  return c.json({ id: await createIdeaCheck(getWorkspaceId(c), getActorId(c), input) }, 201);
});

ideasApi.get("/:id", ...people, async (c) => {
  const { workspaceId: _workspace, ...row } = await findCheck(c);
  const [author] = row.createdBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, row.createdBy)).limit(1) : [];
  return c.json({ ...row, createdBy: author?.name ?? null });
});

/** The same idea before the council again; the old outcome stays until the new one is in. */
ideasApi.post("/:id/retry", ...people, async (c) => {
  const row = await findCheck(c);
  await withinQueue(row.workspaceId, async (tx) => {
    const queued = await tx
      .update(nayaIdeaChecks)
      .set({ status: "queued", error: null, startedAt: null, finishedAt: null })
      .where(and(eq(nayaIdeaChecks.id, row.id), inArray(nayaIdeaChecks.status, ["done", "failed"])))
      .returning({ id: nayaIdeaChecks.id });
    if (!queued.length) throw new HttpError(409, "Cek ini masih berjalan.");
  });
  await audit(row.workspaceId, getActorId(c), "naya.idea.retry", "naya_idea_check", row.id);
  return c.json({ ok: true });
});

ideasApi.delete("/:id", ...people, async (c) => {
  const row = await findCheck(c);
  if (row.status === "running") throw new HttpError(409, "Cek sedang berjalan; hapus setelah selesai.");
  await db.delete(nayaIdeaChecks).where(eq(nayaIdeaChecks.id, row.id));
  await audit(row.workspaceId, getActorId(c), "naya.idea.delete", "naya_idea_check", row.id);
  return c.json({ ok: true });
});
