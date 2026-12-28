import { Hono, type Context } from "hono";
import {
  NAYA_RADAR_CATEGORY_FILTERS,
  NAYA_RADAR_MARK_FILTERS,
  NAYA_RADAR_PAGE_DEFAULT,
  NAYA_RADAR_PAGE_MAX,
  nayaRadarMarkSchema,
  nayaSees,
  type NayaRadarCategoryFilter,
  type NayaRadarMarkFilter,
} from "@repo/shared";
import { createDbClient, nayaRadarJobs, nayaRadarMarks, nayaRadarSources, users } from "@repo/database";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";
import { RADAR_SOURCES } from "./radar-sources.js";
import { lastAttemptAt, refreshAvailableAt, syncRadar } from "./radar-sync.js";

// Job Radar (Owner, Admin and PM, as Job Analyzer): remote UI/UX and developer openings from free public
// job APIs, and the workspace's marks on them. The openings come from radar-sync.ts; this module lists
// them, refreshes them on request (with a cooldown) and saves the marks.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const UUID = /^[0-9a-f-]{36}$/i;
const SOURCE_LABEL = new Map(RADAR_SOURCES.map((source) => [source.id, source.label]));

export const radarApi = new Hono();

/** The same roles as Job Analyzer (NAYA_VIEWS.radar); everyone else gets the same 403 as there. */
const canUse = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), "radar")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};
const internalOnly = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (getActorRole(c) !== "internal") throw new HttpError(403, "Hanya untuk worker.");
  await next();
};
const people = [requireRole(), canUse] as const;
const worker = [requireInternalOrRole(), internalOnly] as const;

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function intOf(value: string | undefined, fallback: number, min: number, upTo: number): number {
  const number = Number(value);
  return Number.isInteger(number) ? Math.max(min, Math.min(upTo, number)) : fallback;
}

/** `%`, `_` and `\` in a search are text, not patterns. */
const likeText = (word: string) => `%${word.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

const JOB_COLUMNS = {
  id: nayaRadarJobs.id,
  source: nayaRadarJobs.source,
  category: nayaRadarJobs.category,
  title: nayaRadarJobs.title,
  company: nayaRadarJobs.company,
  location: nayaRadarJobs.location,
  salary: nayaRadarJobs.salary,
  jobType: nayaRadarJobs.jobType,
  tags: nayaRadarJobs.tags,
  url: nayaRadarJobs.url,
  summary: nayaRadarJobs.summary,
  postedAt: nayaRadarJobs.postedAt,
  fetchedAt: nayaRadarJobs.fetchedAt,
  isActive: nayaRadarJobs.isActive,
  saved: sql<boolean>`coalesce(${nayaRadarMarks.saved}, false)`,
  applied: sql<boolean>`coalesce(${nayaRadarMarks.applied}, false)`,
  note: nayaRadarMarks.note,
  markedByName: users.name,
  markedAt: nayaRadarMarks.updatedAt,
};

/**
 * GET /naya/radar?category=all|uiux|developer&mark=all|saved|applied&source=&q=&limit=&offset=
 * `mark=all` lists the active openings; `saved` / `applied` list the workspace's marked ones, inactive
 * ones included (the team's history stays). Counts are per filter: the category counts under the chosen
 * mark, the mark counts under the chosen category, both under the source and the search.
 */
radarApi.get("/", ...people, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const category = oneOf<NayaRadarCategoryFilter>(c.req.query("category"), NAYA_RADAR_CATEGORY_FILTERS, "all");
  const mark = oneOf<NayaRadarMarkFilter>(c.req.query("mark"), NAYA_RADAR_MARK_FILTERS, "all");
  const sourceQuery = c.req.query("source");
  const source = sourceQuery && SOURCE_LABEL.has(sourceQuery) ? sourceQuery : null;
  const query = (c.req.query("q") ?? "").trim().slice(0, 100);
  const limit = intOf(c.req.query("limit"), NAYA_RADAR_PAGE_DEFAULT, 1, NAYA_RADAR_PAGE_MAX);
  const offset = intOf(c.req.query("offset") ?? c.req.query("cursor"), 0, 0, 100_000);

  // Every word of the search must be in the title, the company or a tag.
  const searched: SQL[] = query
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .map((word) => or(ilike(nayaRadarJobs.title, likeText(word)), ilike(nayaRadarJobs.company, likeText(word)), sql`${nayaRadarJobs.tags}::text ilike ${likeText(word)}`)!);
  const shared: SQL[] = [...searched, ...(source ? [eq(nayaRadarJobs.source, source)] : [])];
  const markCondition = (value: NayaRadarMarkFilter): SQL =>
    value === "saved" ? sql`coalesce(${nayaRadarMarks.saved}, false)` : value === "applied" ? sql`coalesce(${nayaRadarMarks.applied}, false)` : eq(nayaRadarJobs.isActive, true);
  const categoryCondition = (value: NayaRadarCategoryFilter): SQL => (value === "all" ? sql`true` : eq(nayaRadarJobs.category, value));
  const marks = and(eq(nayaRadarMarks.jobId, nayaRadarJobs.id), eq(nayaRadarMarks.workspaceId, workspaceId));

  const [rows, [counts], sourceRows, sourceCounts] = await Promise.all([
    db
      .select(JOB_COLUMNS)
      .from(nayaRadarJobs)
      .leftJoin(nayaRadarMarks, marks)
      .leftJoin(users, eq(users.id, nayaRadarMarks.markedBy))
      .where(and(...shared, markCondition(mark), categoryCondition(category)))
      .orderBy(sql`${nayaRadarJobs.postedAt} desc nulls last`, desc(nayaRadarJobs.fetchedAt), asc(nayaRadarJobs.id))
      .limit(limit + 1)
      .offset(offset),
    db
      .select({
        all: sql<number>`count(*) filter (where ${markCondition(mark)})::int`,
        uiux: sql<number>`count(*) filter (where ${markCondition(mark)} and ${nayaRadarJobs.category} = 'uiux')::int`,
        developer: sql<number>`count(*) filter (where ${markCondition(mark)} and ${nayaRadarJobs.category} = 'developer')::int`,
        markAll: sql<number>`count(*) filter (where ${categoryCondition(category)} and ${nayaRadarJobs.isActive})::int`,
        saved: sql<number>`count(*) filter (where ${categoryCondition(category)} and coalesce(${nayaRadarMarks.saved}, false))::int`,
        applied: sql<number>`count(*) filter (where ${categoryCondition(category)} and coalesce(${nayaRadarMarks.applied}, false))::int`,
      })
      .from(nayaRadarJobs)
      .leftJoin(nayaRadarMarks, marks)
      .where(and(...shared, sql`(${nayaRadarJobs.isActive} or coalesce(${nayaRadarMarks.saved}, false) or coalesce(${nayaRadarMarks.applied}, false))`)),
    db.select().from(nayaRadarSources).where(inArray(nayaRadarSources.source, [...SOURCE_LABEL.keys()])),
    db
      .select({ source: nayaRadarJobs.source, count: sql<number>`count(*)::int` })
      .from(nayaRadarJobs)
      .where(eq(nayaRadarJobs.isActive, true))
      .groupBy(nayaRadarJobs.source),
  ]);

  const categoryCounts = { all: counts?.all ?? 0, uiux: counts?.uiux ?? 0, developer: counts?.developer ?? 0 };
  const markCounts = { all: counts?.markAll ?? 0, saved: counts?.saved ?? 0, applied: counts?.applied ?? 0 };
  const total = mark === "all" ? categoryCounts[category] : markCounts[mark];
  const lastSuccess = sourceRows.reduce<Date | null>((latest, row) => (row.lastSuccessAt && (!latest || row.lastSuccessAt > latest) ? row.lastSuccessAt : latest), null);
  const lastAttempt = sourceRows.reduce<Date | null>((latest, row) => (row.lastAttemptAt && (!latest || row.lastAttemptAt > latest) ? row.lastAttemptAt : latest), null);
  const available = refreshAvailableAt(lastAttempt);

  return c.json({
    jobs: rows.slice(0, limit).map((row) => ({ ...row, sourceLabel: SOURCE_LABEL.get(row.source) ?? row.source })),
    total,
    offset,
    limit,
    nextOffset: rows.length > limit ? offset + limit : null,
    counts: { category: categoryCounts, mark: markCounts },
    sources: RADAR_SOURCES.map((item) => {
      const state = sourceRows.find((row) => row.source === item.id);
      return {
        id: item.id,
        label: item.label,
        homepage: item.homepage,
        count: sourceCounts.find((row) => row.source === item.id)?.count ?? 0,
        lastSuccessAt: state?.lastSuccessAt ?? null,
        error: state?.lastError ?? null,
      };
    }),
    lastSyncedAt: lastSuccess,
    refreshAvailableAt: available,
    fetchedAt: new Date().toISOString(),
  });
});

/** Minutes, rounded up, for the cooldown message. */
const minutesUntil = (at: Date) => Math.max(1, Math.ceil((at.getTime() - Date.now()) / 60_000));

/** "Segarkan": a sync now, unless one ran in the last five minutes (429 with when it may run again). */
radarApi.post("/refresh", ...people, async (c) => {
  const available = refreshAvailableAt(await lastAttemptAt(db));
  if (available) {
    const seconds = Math.max(1, Math.ceil((available.getTime() - Date.now()) / 1000));
    c.header("Retry-After", String(seconds));
    return c.json({ error: `Radar baru saja disinkronkan. Coba lagi dalam ${minutesUntil(available)} menit.`, retryAfterSeconds: seconds, refreshAvailableAt: available.toISOString() }, 429);
  }
  const report = await syncRadar(db, { trigger: "manual" });
  await audit(getWorkspaceId(c), getActorId(c), "naya.radar.refresh", "naya_radar_sources", undefined, {
    inserted: report.inserted,
    updated: report.updated,
    deactivated: report.deactivated,
    failed: report.sources.filter((source) => source.status === "error").map((source) => source.id),
  });
  return c.json({ ok: true, report, refreshAvailableAt: refreshAvailableAt(await lastAttemptAt(db)) });
});

/** The worker's scheduled sync (every two hours). */
radarApi.post("/sync", ...worker, async (c) => c.json(await syncRadar(db, { trigger: "schedule" })));

/**
 * PUT /naya/radar/:id/mark { saved?, applied?, note? }: the workspace's marks on an opening. Only what is
 * sent changes; the row goes once neither mark nor a note is left. Inactive openings can be marked too.
 */
radarApi.put("/:id/mark", ...people, async (c) => {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw new HttpError(404, "Lowongan tidak ditemukan.");
  const input = parseWith(nayaRadarMarkSchema, await c.req.json().catch(() => ({})));
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const [job] = await db.select({ id: nayaRadarJobs.id }).from(nayaRadarJobs).where(eq(nayaRadarJobs.id, id)).limit(1);
  if (!job) throw new HttpError(404, "Lowongan tidak ditemukan.");

  const note = input.note === undefined ? undefined : input.note || null;
  const now = new Date();
  const changes: Partial<typeof nayaRadarMarks.$inferInsert> = { markedBy: actorId, updatedAt: now };
  if (input.saved !== undefined) changes.saved = input.saved;
  if (input.applied !== undefined) changes.applied = input.applied;
  if (note !== undefined) changes.note = note;
  const [row] = await db
    .insert(nayaRadarMarks)
    .values({ workspaceId, jobId: id, saved: input.saved ?? false, applied: input.applied ?? false, note: note ?? null, markedBy: actorId, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: [nayaRadarMarks.workspaceId, nayaRadarMarks.jobId], set: changes })
    .returning();
  const empty = !row!.saved && !row!.applied && !row!.note;
  if (empty) {
    await db
      .delete(nayaRadarMarks)
      .where(and(eq(nayaRadarMarks.id, row!.id), eq(nayaRadarMarks.saved, false), eq(nayaRadarMarks.applied, false), isNull(nayaRadarMarks.note)));
  }
  await audit(workspaceId, actorId, "naya.radar.mark", "naya_radar_job", id, { saved: row!.saved, applied: row!.applied, note: Boolean(row!.note) });
  const [actor] = actorId ? await db.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1) : [];
  return c.json({
    id,
    saved: row!.saved,
    applied: row!.applied,
    note: row!.note,
    markedByName: empty ? null : actor?.name ?? null,
    markedAt: empty ? null : row!.updatedAt,
  });
});

