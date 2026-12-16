import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Hono, type Context } from "hono";
import {
  NAYA_JOB_FIELDS,
  NAYA_JOB_SECTIONS,
  NAYA_PROPOSAL_STATUSES,
  nayaJobCategory,
  nayaJobFinishSchema,
  nayaJobImportSchema,
  nayaJobSchema,
  nayaJobSettingsSchema,
  nayaJobUpdateSchema,
  nayaSees,
  type NayaJobFields,
  type NayaJobSection,
} from "@repo/shared";
import { createDbClient, nayaJobAnalyses, nayaJobSettings, users } from "@repo/database";
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";

// Job Analyzer: Owner, Admin and PM put in a freelance
// job post; job-worker (Claude Code on the host, see job-worker/README.md) claims it with the
// internal token, scores it, decides APPLY/CONSIDER/SKIP and drafts a proposal. The proposals are
// tracked here afterwards (status, format, date sent) for the dashboard and its A/B results.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

/** Screenshots, inside the API's data volume in production (/app/apps/api/data). */
const jobDir = () => resolve(process.env.NAYA_JOB_DIR ?? "./data/jobs");
/** Queued + running per workspace: each is a few minutes of Claude. */
const MAX_PENDING = 10;
/** A job running longer than this was left by a worker that died (the worker gives up at 10 min). */
const STALE_RUN_MS = 30 * 60_000;
const UUID = /^[0-9a-f-]{36}$/i;
const EXTENSIONS = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" } as const;
type ImageType = keyof typeof EXTENSIONS;

/** Built in; a workspace may replace them in the settings. */
export const DEFAULT_PROPOSAL_RULES = `- 120–180 kata, bahasa Inggris profesional dan natural.
- Opening spesifik terhadap kebutuhan klien, bukan sapaan generik.
- Tunjukkan pemahaman masalah, jangan mengulang job description.
- Jelaskan pendekatan solusi secara objektif.
- Hubungkan pengalaman dengan kebutuhan proyek.
- Sertakan 2–3 link portfolio paling relevan saja.
- Akhiri dengan CTA yang natural, misalnya satu pertanyaan tentang proyek.
- Gunakan "I", bukan "We". Jangan gunakan em dash.
- Hindari filler, klaim berlebihan, dan kalimat khas proposal AI.
- Tawarkan desain sampel atau ide awal jika relevan, tapi jangan menulis desain lengkap.
- Jika ada screening questions, jawab masing-masing secara terpisah setelah proposal.`;

export const jobsApi = new Hono();

const canUse = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), "jobs")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};
const internalOnly = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (getActorRole(c) !== "internal") throw new HttpError(403, "Hanya untuk job-worker.");
  await next();
};
const people = [requireRole(), canUse] as const;
const worker = [requireInternalOrRole(), internalOnly] as const;

function jobId(c: Context): string {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw new HttpError(404, "Analisis tidak ditemukan.");
  return id;
}

async function findJob(workspaceId: string, id: string) {
  const [row] = await db.select().from(nayaJobAnalyses).where(and(eq(nayaJobAnalyses.workspaceId, workspaceId), eq(nayaJobAnalyses.id, id))).limit(1);
  if (!row) throw new HttpError(404, "Analisis tidak ditemukan.");
  return row;
}

/** The screenshot of a section, whichever image type it was saved as. */
async function imageFile(id: string, section: NayaJobSection) {
  for (const extension of Object.values(EXTENSIONS)) {
    const file = Bun.file(join(jobDir(), `${id}-${section}.${extension}`));
    if (await file.exists()) return file;
  }
  return null;
}

async function removeImages(id: string, sections: string[]) {
  await Promise.all(sections.flatMap((section) => Object.values(EXTENSIONS).map((extension) => rm(join(jobDir(), `${id}-${section}.${extension}`), { force: true }))));
}

/** Only the fields that say something, so an empty one never hides what Claude read. */
function filled(fields: NayaJobFields): NayaJobFields {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => typeof value === "string" && value.trim() !== "")) as NayaJobFields;
}

async function settingsOf(workspaceId: string) {
  const [row] = await db
    .select({ settings: nayaJobSettings, updatedBy: users.name })
    .from(nayaJobSettings)
    .leftJoin(users, eq(users.id, nayaJobSettings.updatedBy))
    .where(eq(nayaJobSettings.workspaceId, workspaceId))
    .limit(1);
  return {
    profile: row?.settings.profile ?? "",
    proposalRules: row?.settings.proposalRules ?? "",
    defaultProposalRules: DEFAULT_PROPOSAL_RULES,
    updatedAt: row?.settings.updatedAt ?? null,
    updatedBy: row?.updatedBy ?? null,
  };
}

const LIST_COLUMNS = {
  id: nayaJobAnalyses.id, platform: nayaJobAnalyses.platform, jobUrl: nayaJobAnalyses.jobUrl, status: nayaJobAnalyses.status,
  error: nayaJobAnalyses.error, title: nayaJobAnalyses.title, score: nayaJobAnalyses.score, decision: nayaJobAnalyses.decision,
  winChance: nayaJobAnalyses.winChance, goal: nayaJobAnalyses.goal, proposalStatus: nayaJobAnalyses.proposalStatus,
  proposalFormat: nayaJobAnalyses.proposalFormat, sentDate: nayaJobAnalyses.sentDate, tag: nayaJobAnalyses.tag,
  createdAt: nayaJobAnalyses.createdAt, startedAt: nayaJobAnalyses.startedAt, finishedAt: nayaJobAnalyses.finishedAt,
  createdBy: users.name,
};

/* ---------- Owner, Admin and PM ---------- */

// Settings, export and import come before "/:id" so they are never read as an id.
jobsApi.get("/settings", ...people, async (c) => c.json(await settingsOf(getWorkspaceId(c))));

jobsApi.put("/settings", ...people, async (c) => {
  const input = parseWith(nayaJobSettingsSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const values: Partial<typeof nayaJobSettings.$inferInsert> = { updatedBy: actorId, updatedAt: new Date() };
  if (input.profile !== undefined) values.profile = input.profile || null;
  // Empty, or the built-in text unchanged: keep following the built-in rules.
  if (input.proposalRules !== undefined) values.proposalRules = input.proposalRules && input.proposalRules !== DEFAULT_PROPOSAL_RULES ? input.proposalRules : null;
  await db.insert(nayaJobSettings).values({ workspaceId, ...values }).onConflictDoUpdate({ target: nayaJobSettings.workspaceId, set: values });
  await audit(workspaceId, actorId, "naya.job.settings.update", "naya_job_settings", workspaceId, { profile: input.profile !== undefined, proposalRules: input.proposalRules !== undefined });
  return c.json(await settingsOf(workspaceId));
});

jobsApi.get("/", ...people, async (c) => {
  const rows = await db
    .select(LIST_COLUMNS)
    .from(nayaJobAnalyses)
    .leftJoin(users, eq(users.id, nayaJobAnalyses.createdBy))
    .where(eq(nayaJobAnalyses.workspaceId, getWorkspaceId(c)))
    .orderBy(desc(nayaJobAnalyses.createdAt))
    .limit(1000);
  return c.json({ jobs: rows, fetchedAt: new Date().toISOString() });
});

/** Every record in full, for a backup or another tool. Screenshots are not included. */
jobsApi.get("/export", ...people, async (c) => {
  const rows = await db
    .select()
    .from(nayaJobAnalyses)
    .where(eq(nayaJobAnalyses.workspaceId, getWorkspaceId(c)))
    .orderBy(desc(nayaJobAnalyses.createdAt));
  const proposals = rows.map(({ workspaceId: _workspace, createdBy: _by, imageSections: _images, ...row }) => row);
  return c.json({ exportedAt: new Date().toISOString(), proposals });
});

/**
 * Proposals from the standalone Job Analyzer page (its "Export JSON", or a file from /export here),
 * saved as finished analyses. A record already imported (same id) is updated, not added again.
 */
jobsApi.post("/import", ...people, async (c) => {
  const { proposals } = parseWith(nayaJobImportSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
  let saved = 0;
  for (const item of proposals) {
    const raw = (item.fields ?? {}) as Record<string, unknown>;
    const fields = Object.fromEntries(NAYA_JOB_FIELDS.flatMap((key) => (typeof raw[key] === "string" && raw[key] ? [[key, (raw[key] as string).slice(0, 20_000)]] : []))) as NayaJobFields;
    const score = typeof item.score?.total === "number" ? Math.max(0, Math.min(100, Math.round(item.score.total))) : null;
    const created = item.createdAt && !Number.isNaN(Date.parse(item.createdAt)) ? new Date(item.createdAt) : new Date();
    const values = {
      platform: text(item.platform, 60) ?? "Upwork",
      fields,
      extra: text(raw.extra, 5000),
      status: "done",
      title: text(item.title, 300) ?? fields.title ?? "Untitled job",
      score,
      result: {
        criteria: (item.score?.details ?? []).slice(0, 10).map((detail) => ({ name: detail.name.slice(0, 80), score: Math.round(detail.score), max: Math.round(detail.max) || 1, reason: (detail.reason ?? "").slice(0, 600) })),
        redFlags: (item.score?.redFlags ?? []).slice(0, 15).map((flag) => flag.slice(0, 300)),
        questions: [],
        imported: true,
      },
      proposalText: text(item.proposalText, 10_000),
      proposalStatus: (NAYA_PROPOSAL_STATUSES as readonly string[]).includes(item.status ?? "") ? item.status! : "Draft",
      proposalFormat: text(item.format, 100),
      sentDate: typeof item.sentDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(item.sentDate) ? item.sentDate.slice(0, 10) : null,
      finishedAt: created,
      updatedAt: new Date(),
    };
    await db
      .insert(nayaJobAnalyses)
      .values({ workspaceId, externalId: item.id, createdBy: actorId, createdAt: created, ...values })
      .onConflictDoUpdate({ target: [nayaJobAnalyses.workspaceId, nayaJobAnalyses.externalId], set: values });
    saved++;
  }
  await audit(workspaceId, actorId, "naya.job.import", "naya_job_analysis", workspaceId, { count: saved });
  return c.json({ saved });
});

jobsApi.post("/", ...people, async (c) => {
  const input = parseWith(nayaJobSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const images = input.images.map(({ section, dataUrl }) => {
    const [, type, data] = dataUrl.match(/^data:(image\/[a-z]+);base64,(.*)$/)!;
    return { section, type: type as ImageType, bytes: Buffer.from(data!, "base64") };
  });
  // The screenshots go on disk first, so the worker never claims a job whose images are missing.
  const id = crypto.randomUUID();
  await mkdir(jobDir(), { recursive: true });
  for (const image of images) await Bun.write(join(jobDir(), `${id}-${image.section}.${EXTENSIONS[image.type]}`), image.bytes);
  try {
    await db.transaction(async (tx) => {
      // Serializes count + insert per workspace, so concurrent requests cannot pass the cap together.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`naya-job:${workspaceId}`}))`);
      const [pending] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(nayaJobAnalyses)
        .where(and(eq(nayaJobAnalyses.workspaceId, workspaceId), inArray(nayaJobAnalyses.status, ["queued", "running"])));
      if ((pending?.count ?? 0) >= MAX_PENDING) throw new HttpError(409, `Sudah ada ${MAX_PENDING} analisis dalam antrean. Tunggu sampai ada yang selesai.`);
      await tx.insert(nayaJobAnalyses).values({
        id,
        workspaceId,
        platform: input.platform,
        jobUrl: input.jobUrl || null,
        pageText: input.pageText || null,
        fields: filled(input.fields),
        extra: input.extra || null,
        goal: input.goal,
        imageSections: images.map((image) => image.section),
        title: input.fields.title || null,
        createdBy: actorId,
      });
    });
  } catch (error) {
    await removeImages(id, images.map((image) => image.section));
    throw error;
  }
  await audit(workspaceId, actorId, "naya.job.create", "naya_job_analysis", id, { platform: input.platform, goal: input.goal, url: Boolean(input.jobUrl), images: images.length });
  return c.json({ id }, 201);
});

jobsApi.get("/:id", ...people, async (c) => {
  const { workspaceId: _workspace, ...row } = await findJob(getWorkspaceId(c), jobId(c));
  const [author] = row.createdBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, row.createdBy)).limit(1) : [];
  return c.json({ ...row, createdBy: author?.name ?? null });
});

jobsApi.get("/:id/images/:section", ...people, async (c) => {
  const id = jobId(c);
  const section = c.req.param("section") as NayaJobSection;
  if (!(NAYA_JOB_SECTIONS as readonly string[]).includes(section)) throw new HttpError(404, "Screenshot tidak ditemukan.");
  await findJob(getWorkspaceId(c), id);
  const file = await imageFile(id, section);
  if (!file) throw new HttpError(404, "Screenshot tidak ditemukan.");
  return new Response(file, { headers: { "content-type": file.type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
});

/** The proposal the PM sent and how it went. */
jobsApi.put("/:id", ...people, async (c) => {
  const id = jobId(c);
  const workspaceId = getWorkspaceId(c);
  await findJob(workspaceId, id);
  const input = parseWith(nayaJobUpdateSchema, await c.req.json());
  const values: Partial<typeof nayaJobAnalyses.$inferInsert> = { updatedAt: new Date() };
  if (input.proposalStatus) values.proposalStatus = input.proposalStatus;
  if (input.proposalFormat !== undefined) values.proposalFormat = input.proposalFormat || null;
  if (input.proposalText !== undefined) values.proposalText = input.proposalText || null;
  if (input.tag !== undefined) values.tag = input.tag || null;
  if (input.sentDate !== undefined) values.sentDate = input.sentDate;
  // Sent without a date: today, so it counts in this month's results.
  if (input.proposalStatus && input.proposalStatus !== "Draft" && !input.sentDate) {
    const [current] = await db.select({ sentDate: nayaJobAnalyses.sentDate }).from(nayaJobAnalyses).where(eq(nayaJobAnalyses.id, id)).limit(1);
    if (!current?.sentDate) values.sentDate = new Date().toISOString().slice(0, 10);
  }
  await db.update(nayaJobAnalyses).set(values).where(eq(nayaJobAnalyses.id, id));
  await audit(workspaceId, getActorId(c), "naya.job.update", "naya_job_analysis", id, { proposalStatus: input.proposalStatus, proposalFormat: input.proposalFormat });
  return c.json({ ok: true });
});

/** Analyze again (after a failure, or with a changed profile): the same input goes back in the queue. */
jobsApi.post("/:id/retry", ...people, async (c) => {
  const id = jobId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findJob(workspaceId, id);
  if (row.status === "queued" || row.status === "running") throw new HttpError(409, "Analisis ini masih berjalan.");
  if (row.externalId && !row.pageText && !row.jobUrl && !Object.keys(row.fields as object).length) throw new HttpError(409, "Data impor ini tidak punya isi job untuk dianalisis ulang.");
  await db.update(nayaJobAnalyses).set({ status: "queued", error: null, startedAt: null, finishedAt: null, updatedAt: new Date() }).where(eq(nayaJobAnalyses.id, id));
  await audit(workspaceId, getActorId(c), "naya.job.retry", "naya_job_analysis", id);
  return c.json({ ok: true });
});

jobsApi.delete("/:id", ...people, async (c) => {
  const id = jobId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findJob(workspaceId, id);
  if (row.status === "running") throw new HttpError(409, "Analisis sedang berjalan; hapus setelah selesai.");
  await db.delete(nayaJobAnalyses).where(eq(nayaJobAnalyses.id, id));
  await removeImages(id, row.imageSections);
  await audit(workspaceId, getActorId(c), "naya.job.delete", "naya_job_analysis", id);
  return c.json({ ok: true });
});

/* ---------- job-worker (x-internal-token + x-workspace-id) ---------- */

/**
 * The oldest queued analysis, now running, with everything Claude needs: the input, the screenshots
 * (base64) and the workspace's profile and proposal rules. null when there is none. Also fails runs
 * left by a dead worker.
 */
jobsApi.post("/claim", ...worker, async (c) => {
  const workspaceId = getWorkspaceId(c);
  await db
    .update(nayaJobAnalyses)
    .set({ status: "failed", error: "Worker berhenti sebelum analisis selesai. Klik Analisis ulang.", finishedAt: new Date() })
    .where(and(eq(nayaJobAnalyses.workspaceId, workspaceId), eq(nayaJobAnalyses.status, "running"), lt(nayaJobAnalyses.startedAt, new Date(Date.now() - STALE_RUN_MS))));
  const job = await db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: nayaJobAnalyses.id })
      .from(nayaJobAnalyses)
      .where(and(eq(nayaJobAnalyses.workspaceId, workspaceId), eq(nayaJobAnalyses.status, "queued")))
      .orderBy(asc(nayaJobAnalyses.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [claimed] = await tx.update(nayaJobAnalyses).set({ status: "running", startedAt: new Date() }).where(eq(nayaJobAnalyses.id, next.id)).returning();
    return claimed ?? null;
  });
  if (!job) return c.json({ job: null });
  const images = [];
  for (const section of job.imageSections as NayaJobSection[]) {
    const file = await imageFile(job.id, section);
    if (file) images.push({ section, mediaType: file.type.split(";")[0], data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }
  const settings = await settingsOf(workspaceId);
  return c.json({
    job: {
      id: job.id, platform: job.platform, jobUrl: job.jobUrl, pageText: job.pageText, fields: job.fields, extra: job.extra, goal: job.goal, images,
      profile: settings.profile, proposalRules: settings.proposalRules || DEFAULT_PROPOSAL_RULES,
    },
  });
});

jobsApi.post("/:id/finish", ...worker, async (c) => {
  const id = jobId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findJob(workspaceId, id);
  if (row.status !== "running") throw new HttpError(409, "Analisis ini tidak sedang berjalan.");
  const result = parseWith(nayaJobFinishSchema, await c.req.json());
  if (result.status === "failed") {
    await db.update(nayaJobAnalyses).set({ status: "failed", error: result.error, finishedAt: new Date(), updatedAt: new Date() }).where(eq(nayaJobAnalyses.id, id));
  } else {
    // What the PM typed wins over what Claude read.
    const fields = { ...filled(result.fields), ...filled(row.fields as NayaJobFields) };
    await db
      .update(nayaJobAnalyses)
      .set({
        status: "done",
        error: null,
        fields,
        platform: row.platform === "Upwork" && result.platform ? result.platform : row.platform,
        title: fields.title || row.title || "Untitled job",
        score: result.score,
        decision: result.decision,
        winChance: result.winChance ?? null,
        result: { criteria: result.criteria, redFlags: result.redFlags, questions: result.questions, category: nayaJobCategory(result.score), ...(result.sourceNote ? { sourceNote: result.sourceNote } : {}) },
        analysis: result.analysis,
        // A proposal already sent is the one that was sent; a draft is replaced by the new one.
        proposalText: row.proposalStatus === "Draft" ? (result.proposal ?? row.proposalText) : (row.proposalText ?? result.proposal ?? null),
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(nayaJobAnalyses.id, id));
  }
  await audit(workspaceId, null, `naya.job.${result.status}`, "naya_job_analysis", id);
  return c.json({ ok: true });
});
