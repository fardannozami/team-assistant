import { mkdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Hono, type Context } from "hono";
import { nayaSees, nayaVideoFinishSchema, nayaVideoSchema, nayaVideoSettingsSchema } from "@repo/shared";
import { createDbClient, nayaVideos, nayaVideoSettings, users } from "@repo/database";
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { decryptSecret, encryptSecret } from "../../lib/secrets.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";

// Video Reels: Owner/Admin queue a topic; video-worker (Claude Code + HyperFrames on the host, see
// video-worker/README.md) claims jobs with the internal token, renders, and uploads the MP4 here.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

/** Inside the API's data volume in production (/app/apps/api/data). */
const VIDEO_DIR = resolve(process.env.NAYA_VIDEO_DIR ?? "./data/videos");
const MAX_BYTES = 100 * 1024 * 1024;
/** Queued + running per workspace: each reel is minutes of Claude, TTS and rendering. */
const MAX_PENDING = 5;
/** A job running longer than this was left by a worker that died (the worker gives up at 45 min). */
const STALE_RUN_MS = 90 * 60_000;
const UUID = /^[0-9a-f-]{36}$/i;

export const videosApi = new Hono();

const canMake = async (c: Context, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), "videos")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};
const internalOnly = async (c: Context, next: () => Promise<void>) => {
  if (getActorRole(c) !== "internal") throw new HttpError(403, "Hanya untuk video-worker.");
  await next();
};
const worker = [requireInternalOrRole(), internalOnly] as const;

const filePath = (id: string) => join(VIDEO_DIR, `${id}.mp4`);

function videoId(c: Context): string {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw new HttpError(404, "Video tidak ditemukan.");
  return id;
}

async function findVideo(workspaceId: string, id: string) {
  const [row] = await db.select().from(nayaVideos).where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos.id, id))).limit(1);
  if (!row) throw new HttpError(404, "Video tidak ditemukan.");
  return row;
}

/** The workspace's HeyGen key, decrypted; null when none is set or it can no longer be read. */
async function heygenKey(workspaceId: string): Promise<string | null> {
  const [row] = await db.select({ key: nayaVideoSettings.heygenApiKey }).from(nayaVideoSettings).where(eq(nayaVideoSettings.workspaceId, workspaceId)).limit(1);
  if (!row?.key) return null;
  try {
    return await decryptSecret(row.key);
  } catch {
    console.warn(`naya videos: HeyGen key of workspace ${workspaceId} cannot be decrypted (ENCRYPTION_KEY changed?)`);
    return null;
  }
}

async function settingsOf(workspaceId: string) {
  const [row] = await db
    .select({ hint: nayaVideoSettings.heygenApiKeyHint, updatedAt: nayaVideoSettings.updatedAt, updatedBy: users.name })
    .from(nayaVideoSettings)
    .leftJoin(users, eq(users.id, nayaVideoSettings.updatedBy))
    .where(eq(nayaVideoSettings.workspaceId, workspaceId))
    .limit(1);
  return { heygen: { configured: Boolean(row?.hint), hint: row?.hint ?? null, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null } };
}

/* ---------- Owner/Admin ---------- */

// Settings come before "/:id" so "settings" is never read as a video id.
videosApi.get("/settings", requireRole(), canMake, async (c) => c.json(await settingsOf(getWorkspaceId(c))));

/** Bring your own key: the workspace's HeyGen API key for the voiceover. Never sent back, only its last 4 characters. */
videosApi.put("/settings", requireRole(), canMake, async (c) => {
  const { heygenApiKey } = parseWith(nayaVideoSettingsSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const values = { heygenApiKey: await encryptSecret(heygenApiKey), heygenApiKeyHint: heygenApiKey.slice(-4), updatedBy: actorId, updatedAt: new Date() };
  await db.insert(nayaVideoSettings).values({ workspaceId, ...values }).onConflictDoUpdate({ target: nayaVideoSettings.workspaceId, set: values });
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { heygen: true });
  return c.json(await settingsOf(workspaceId));
});

videosApi.delete("/settings", requireRole(), canMake, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  await db
    .update(nayaVideoSettings)
    .set({ heygenApiKey: null, heygenApiKeyHint: null, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(nayaVideoSettings.workspaceId, workspaceId));
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { heygen: false });
  return c.json(await settingsOf(workspaceId));
});

videosApi.get("/", requireRole(), canMake, async (c) => {
  const rows = await db
    .select({
      id: nayaVideos.id, topic: nayaVideos.topic, durationSec: nayaVideos.durationSec, notes: nayaVideos.notes, voiceover: nayaVideos.voiceover,
      status: nayaVideos.status, title: nayaVideos.title, caption: nayaVideos.caption, error: nayaVideos.error,
      fileBytes: nayaVideos.fileBytes, createdAt: nayaVideos.createdAt, startedAt: nayaVideos.startedAt,
      finishedAt: nayaVideos.finishedAt, createdBy: users.name,
    })
    .from(nayaVideos)
    .leftJoin(users, eq(users.id, nayaVideos.createdBy))
    .where(eq(nayaVideos.workspaceId, getWorkspaceId(c)))
    .orderBy(desc(nayaVideos.createdAt))
    .limit(50);
  return c.json({ videos: rows, fetchedAt: new Date().toISOString() });
});

videosApi.post("/", requireRole(), canMake, async (c) => {
  const input = parseWith(nayaVideoSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const [pending] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(nayaVideos)
    .where(and(eq(nayaVideos.workspaceId, workspaceId), inArray(nayaVideos.status, ["queued", "running"])));
  // Without a key the voiceover would only fail after minutes of Claude; the form offers "Tanpa suara" instead.
  if (input.voiceover && !(await heygenKey(workspaceId))) throw new HttpError(409, "Isi API key HeyGen dulu, atau pilih video tanpa suara.");
  if ((pending?.count ?? 0) >= MAX_PENDING) throw new HttpError(409, `Sudah ada ${MAX_PENDING} video dalam antrean. Tunggu sampai ada yang selesai.`);
  const [row] = await db
    .insert(nayaVideos)
    .values({ workspaceId, topic: input.topic, durationSec: input.durationSec, notes: input.notes || null, voiceover: input.voiceover, createdBy: actorId })
    .returning({ id: nayaVideos.id });
  await audit(workspaceId, actorId, "naya.video.create", "naya_video", row!.id, { topic: input.topic, durationSec: input.durationSec, voiceover: input.voiceover });
  return c.json({ id: row!.id }, 201);
});

videosApi.get("/:id/file", requireRole(), canMake, async (c) => {
  const id = videoId(c);
  const row = await findVideo(getWorkspaceId(c), id);
  const file = Bun.file(filePath(id));
  if (row.status !== "done" || !(await file.exists())) throw new HttpError(404, "File video belum ada.");
  return new Response(file, {
    headers: { "content-type": "video/mp4", "content-length": String(file.size), "content-disposition": `inline; filename="reel-${id.slice(0, 8)}.mp4"`, "cache-control": "private, max-age=3600" },
  });
});

videosApi.delete("/:id", requireRole(), canMake, async (c) => {
  const id = videoId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findVideo(workspaceId, id);
  if (row.status === "running") throw new HttpError(409, "Video sedang dibuat; hapus setelah selesai.");
  await db.delete(nayaVideos).where(eq(nayaVideos.id, id));
  await rm(filePath(id), { force: true });
  await audit(workspaceId, getActorId(c), "naya.video.delete", "naya_video", id);
  return c.json({ ok: true });
});

/* ---------- video-worker (x-internal-token + x-workspace-id) ---------- */

/**
 * The oldest queued job, now running; null when there is none. Also fails runs left by a dead worker.
 * Carries the workspace's own HeyGen key (if set), which the worker passes to Claude's tools as HEYGEN_API_KEY.
 */
videosApi.post("/claim", ...worker, async (c) => {
  const workspaceId = getWorkspaceId(c);
  await db
    .update(nayaVideos)
    .set({ status: "failed", error: "Worker berhenti sebelum video selesai.", finishedAt: new Date() })
    .where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos.status, "running"), lt(nayaVideos.startedAt, new Date(Date.now() - STALE_RUN_MS))));
  const job = await db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: nayaVideos.id })
      .from(nayaVideos)
      .where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos.status, "queued")))
      .orderBy(asc(nayaVideos.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [claimed] = await tx
      .update(nayaVideos)
      .set({ status: "running", startedAt: new Date() })
      .where(eq(nayaVideos.id, next.id))
      .returning({ id: nayaVideos.id, topic: nayaVideos.topic, durationSec: nayaVideos.durationSec, notes: nayaVideos.notes, voiceover: nayaVideos.voiceover });
    return claimed ?? null;
  });
  return c.json({ job: job && { ...job, heygenApiKey: job.voiceover ? await heygenKey(workspaceId) : null } });
});

/** The rendered MP4 as the raw request body. */
videosApi.put("/:id/file", ...worker, async (c) => {
  const id = videoId(c);
  const row = await findVideo(getWorkspaceId(c), id);
  if (row.status !== "running") throw new HttpError(409, "Video ini tidak sedang dibuat.");
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) throw new HttpError(400, "File video kosong atau lebih dari 100 MB.");
  await mkdir(VIDEO_DIR, { recursive: true });
  // Written next to the target and renamed, so a half-written file is never served.
  const partial = `${filePath(id)}.part`;
  await Bun.write(partial, body);
  await rename(partial, filePath(id));
  await db.update(nayaVideos).set({ fileBytes: body.byteLength }).where(eq(nayaVideos.id, id));
  return c.json({ ok: true, bytes: body.byteLength });
});

videosApi.post("/:id/finish", ...worker, async (c) => {
  const id = videoId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findVideo(workspaceId, id);
  if (row.status !== "running") throw new HttpError(409, "Video ini tidak sedang dibuat.");
  const result = parseWith(nayaVideoFinishSchema, await c.req.json());
  if (result.status === "done" && !row.fileBytes) throw new HttpError(409, "Unggah file video dulu.");
  await db
    .update(nayaVideos)
    .set(result.status === "done"
      ? { status: "done", title: result.title || null, caption: result.caption || null, error: null, finishedAt: new Date() }
      : { status: "failed", error: result.error, finishedAt: new Date() })
    .where(eq(nayaVideos.id, id));
  await audit(workspaceId, null, `naya.video.${result.status}`, "naya_video", id);
  return c.json({ ok: true });
});
