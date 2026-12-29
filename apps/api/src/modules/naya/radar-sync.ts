import { nayaRadarJobs, nayaRadarMarks, nayaRadarSources } from "@repo/database";
import { and, eq, inArray, isNull, lt, lte, max, notExists, or, sql } from "drizzle-orm";
import { NAYA_RADAR_REFRESH_COOLDOWN_MS } from "@repo/shared";
import { dedupeRadarJobs, keepRadarJobs, type RadarJobInput } from "./radar-classify.js";
import { DEFAULT_RADAR_USER_AGENT, RADAR_SOURCES, type RadarSource, type RadarSourceResult } from "./radar-sources.js";

// Job Radar sync: reads every due source at once (Promise.allSettled, each within its own time limit, so a
// slow or broken source never holds up or fails the rest), keeps the remote UI/UX and developer openings,
// drops duplicates across sources, upserts them and marks what a source stopped listing inactive. Run by
// the worker every two hours (POST /naya/radar/sync, internal) and by "Segarkan" (POST /naya/radar/refresh).
// Openings are shared by every workspace; marks are not touched here, except that a marked opening is
// never deleted.

type Db = ReturnType<typeof import("@repo/database").createDbClient>;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** A scheduled run skips a source read less than this long ago (the worker runs every two hours). */
export const RADAR_SCHEDULE_FLOOR_MS = 90 * MINUTE;
/** An inactive opening nobody marked is deleted after this long, unless NAYA_RADAR_RETENTION_DAYS says otherwise. */
export const RADAR_RETENTION_DAYS = 14;
/** The longest NAYA_RADAR_RETENTION_DAYS taken (ten years); a larger value is cut to it. */
export const RADAR_RETENTION_DAYS_MAX = 3650;
/** An opening no source listed for this long is inactive, even if its source kept failing or was removed. */
export const RADAR_UNSEEN_DAYS = 7;
const UPSERT_CHUNK = 100;

/**
 * How many days an inactive opening nobody marked is kept: NAYA_RADAR_RETENTION_DAYS, a whole number of days
 * from 1 (at most RADAR_RETENTION_DAYS_MAX). Empty, zero or not a whole number: RADAR_RETENTION_DAYS. Read on
 * every sync, so a new value applies once the API restarts with it.
 */
export function radarRetentionDays(value: string | undefined = process.env.NAYA_RADAR_RETENTION_DAYS): number {
  const text = value?.trim() ?? "";
  if (!/^\d+$/.test(text)) return RADAR_RETENTION_DAYS;
  const days = Number(text);
  return days < 1 ? RADAR_RETENTION_DAYS : Math.min(days, RADAR_RETENTION_DAYS_MAX);
}

export type RadarTrigger = "schedule" | "manual";

export interface RadarSourceReport {
  id: string;
  label: string;
  /** ok: read in full; partial: some requests failed (nothing was marked inactive); skipped: read recently. */
  status: "ok" | "partial" | "error" | "skipped";
  listed: number;
  kept: number;
  ms: number;
  error?: string;
}

export interface RadarSyncReport {
  trigger: RadarTrigger;
  startedAt: string;
  finishedAt: string;
  sources: RadarSourceReport[];
  inserted: number;
  updated: number;
  /** New openings left out because another source's copy is already shown. */
  duplicates: number;
  deactivated: number;
  purged: number;
}

export interface RadarSyncOptions {
  trigger: RadarTrigger;
  fetch?: typeof fetch;
  now?: () => Date;
  sources?: readonly RadarSource[];
  userAgent?: string;
}

const short = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").slice(0, 300);

/** Rejects after `ms`, for an adapter that does not stop at the abort signal by itself. */
function within<T>(ms: number, work: Promise<T>, controller: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort(new Error(`no answer within ${Math.round(ms / 1000)} s`));
      reject(new Error(`no answer within ${Math.round(ms / 1000)} s`));
    }, ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Takes the sources that are due: moving `last_attempt_at` is the claim, so two syncs at once (the worker
 * and a "Segarkan", or two API containers) never read the same source twice.
 */
async function claimSources(db: Db, sources: readonly RadarSource[], trigger: RadarTrigger, now: Date): Promise<Set<string>> {
  await db
    .insert(nayaRadarSources)
    .values(sources.map((source) => ({ source: source.id })))
    .onConflictDoNothing();
  const claimed = new Set<string>();
  for (const source of sources) {
    const floor = trigger === "schedule" ? Math.max(source.minIntervalMs, RADAR_SCHEDULE_FLOOR_MS) : source.minIntervalMs;
    const [row] = await db
      .update(nayaRadarSources)
      .set({ lastAttemptAt: now, updatedAt: now })
      .where(and(eq(nayaRadarSources.source, source.id), or(isNull(nayaRadarSources.lastAttemptAt), lte(nayaRadarSources.lastAttemptAt, new Date(now.getTime() - floor)))))
      .returning({ source: nayaRadarSources.source });
    if (row) claimed.add(row.source);
  }
  return claimed;
}

async function upsertJobs(db: Db, jobs: readonly RadarJobInput[], now: Date): Promise<{ inserted: number; updated: number }> {
  let inserted = 0;
  let updated = 0;
  for (let at = 0; at < jobs.length; at += UPSERT_CHUNK) {
    const rows = jobs.slice(at, at + UPSERT_CHUNK).map((job) => ({
      source: job.source,
      externalId: job.externalId,
      category: job.category,
      title: job.title,
      company: job.company,
      location: job.location,
      salary: job.salary,
      jobType: job.jobType,
      tags: job.tags,
      url: job.url,
      summary: job.summary,
      dedupeKey: job.dedupeKey,
      postedAt: job.postedAt,
      fetchedAt: now,
      lastSeenAt: now,
      isActive: true,
    }));
    const result = await db
      .insert(nayaRadarJobs)
      .values(rows)
      .onConflictDoUpdate({
        target: [nayaRadarJobs.source, nayaRadarJobs.externalId],
        set: {
          category: sql`excluded.category`,
          title: sql`excluded.title`,
          company: sql`excluded.company`,
          location: sql`excluded.location`,
          salary: sql`excluded.salary`,
          jobType: sql`excluded.job_type`,
          // A run that did not read the description (Greenhouse reads a few per run) keeps the stored one.
          tags: sql`case when jsonb_array_length(excluded.tags) > 0 then excluded.tags else ${nayaRadarJobs.tags} end`,
          summary: sql`coalesce(excluded.summary, ${nayaRadarJobs.summary})`,
          url: sql`excluded.url`,
          dedupeKey: sql`excluded.dedupe_key`,
          postedAt: sql`coalesce(excluded.posted_at, ${nayaRadarJobs.postedAt})`,
          lastSeenAt: sql`excluded.last_seen_at`,
          isActive: sql`true`,
        },
      })
      .returning({ inserted: sql<boolean>`(xmax = 0)` });
    for (const row of result) row.inserted ? inserted++ : updated++;
  }
  return { inserted, updated };
}

let running: Promise<RadarSyncReport> | null = null;

/**
 * One sync. A second call while one runs in this process waits for it and gets its report; another
 * process is kept off the same sources by the claim.
 */
export function syncRadar(db: Db, options: RadarSyncOptions): Promise<RadarSyncReport> {
  if (!running) running = runSync(db, options).finally(() => { running = null; });
  return running;
}

async function runSync(db: Db, options: RadarSyncOptions): Promise<RadarSyncReport> {
  const now = options.now?.() ?? new Date();
  const sources = options.sources ?? RADAR_SOURCES;
  const doFetch = options.fetch ?? fetch;
  const claimed = await claimSources(db, sources, options.trigger, now);
  const due = sources.filter((source) => claimed.has(source.id));

  // What is stored already: Greenhouse skips the description of those that have one, an old opening stays
  // while it is listed, and the stored copy of a duplicate is the one kept.
  const stored = due.length
    ? await db
      .select({ source: nayaRadarJobs.source, externalId: nayaRadarJobs.externalId, hasSummary: sql<boolean>`${nayaRadarJobs.summary} is not null`, isActive: nayaRadarJobs.isActive })
      .from(nayaRadarJobs)
      .where(inArray(nayaRadarJobs.source, due.map((source) => source.id)))
    : [];
  const storedIds = (source: string) => new Set(stored.filter((row) => row.source === source).map((row) => row.externalId));
  const withSummary = new Set(stored.filter((row) => row.hasSummary).map((row) => `${row.source}:${row.externalId}`));
  const activeStored = new Set(stored.filter((row) => row.isActive).map((row) => `${row.source}:${row.externalId}`));

  const reads = await Promise.allSettled(
    due.map(async (source) => {
      const started = Date.now();
      const controller = new AbortController();
      const result: RadarSourceResult = await within(
        source.timeoutMs,
        source.read({
          fetch: doFetch,
          signal: controller.signal,
          userAgent: options.userAgent ?? process.env.NAYA_RADAR_USER_AGENT ?? DEFAULT_RADAR_USER_AGENT,
          hasSummary: (externalId) => withSummary.has(`${source.id}:${externalId}`),
        }),
        controller,
      );
      return { result, ms: Date.now() - started };
    }),
  );

  const reports: RadarSourceReport[] = [];
  const kept: RadarJobInput[] = [];
  const complete = new Set<string>();
  due.forEach((source, at) => {
    const read = reads[at]!;
    if (read.status === "rejected") {
      reports.push({ id: source.id, label: source.label, status: "error", listed: 0, kept: 0, ms: 0, error: short(read.reason) });
      return;
    }
    const jobs = keepRadarJobs(source.id, read.value.result.candidates, { now, stored: storedIds(source.id) });
    kept.push(...jobs);
    if (!read.value.result.partial) complete.add(source.id);
    reports.push({
      id: source.id,
      label: source.label,
      status: read.value.result.partial ? "partial" : "ok",
      listed: read.value.result.candidates.length,
      kept: jobs.length,
      ms: read.value.ms,
    });
  });
  for (const source of sources) if (!claimed.has(source.id)) reports.push({ id: source.id, label: source.label, status: "skipped", listed: 0, kept: 0, ms: 0 });

  // One copy per company + title in this run, then none for a new opening another source already shows.
  const unique = dedupeRadarJobs(kept, { priority: sources.map((source) => source.id), stored: activeStored });
  const fresh = unique.filter((job) => !activeStored.has(`${job.source}:${job.externalId}`));
  const twins = fresh.length
    ? await db
      .select({ source: nayaRadarJobs.source, externalId: nayaRadarJobs.externalId, dedupeKey: nayaRadarJobs.dedupeKey })
      .from(nayaRadarJobs)
      .where(and(eq(nayaRadarJobs.isActive, true), inArray(nayaRadarJobs.dedupeKey, [...new Set(fresh.map((job) => job.dedupeKey))])))
    : [];
  const shownElsewhere = (job: RadarJobInput) => twins.some((row) => row.dedupeKey === job.dedupeKey && !(row.source === job.source && row.externalId === job.externalId));
  const toStore = unique.filter((job) => activeStored.has(`${job.source}:${job.externalId}`) || !shownElsewhere(job));
  const { inserted, updated } = await upsertJobs(db, toStore, now);

  // A source read in full: what it no longer lists (or no longer passes) is inactive. A partial read marks
  // nothing, since a board that failed would look empty.
  let deactivated = 0;
  if (complete.size) {
    const gone = await db
      .update(nayaRadarJobs)
      .set({ isActive: false })
      .where(and(inArray(nayaRadarJobs.source, [...complete]), eq(nayaRadarJobs.isActive, true), lt(nayaRadarJobs.lastSeenAt, now)))
      .returning({ id: nayaRadarJobs.id });
    deactivated += gone.length;
  }
  const unseen = await db
    .update(nayaRadarJobs)
    .set({ isActive: false })
    .where(and(eq(nayaRadarJobs.isActive, true), lt(nayaRadarJobs.lastSeenAt, new Date(now.getTime() - RADAR_UNSEEN_DAYS * DAY))))
    .returning({ id: nayaRadarJobs.id });
  deactivated += unseen.length;

  // Inactive and marked by no workspace for the retention period: gone. A marked one stays for good.
  const purged = await db
    .delete(nayaRadarJobs)
    .where(
      and(
        eq(nayaRadarJobs.isActive, false),
        lt(nayaRadarJobs.lastSeenAt, new Date(now.getTime() - radarRetentionDays() * DAY)),
        notExists(db.select({ one: sql`1` }).from(nayaRadarMarks).where(eq(nayaRadarMarks.jobId, nayaRadarJobs.id))),
      ),
    )
    .returning({ id: nayaRadarJobs.id });

  for (const report of reports) {
    if (report.status === "skipped") continue;
    await db
      .update(nayaRadarSources)
      .set(report.status === "error" ? { lastError: report.error ?? "failed", updatedAt: now } : { lastSuccessAt: now, lastError: report.status === "partial" ? "Sebagian permintaan gagal." : null, lastCount: report.kept, updatedAt: now })
      .where(eq(nayaRadarSources.source, report.id));
  }

  return {
    trigger: options.trigger,
    startedAt: now.toISOString(),
    finishedAt: new Date().toISOString(),
    sources: reports,
    inserted,
    updated,
    duplicates: unique.length - toStore.length + (kept.length - unique.length),
    deactivated,
    purged: purged.length,
  };
}

/** When the last sync started (any source), for the refresh cooldown. */
export async function lastAttemptAt(db: Db, sources: readonly RadarSource[] = RADAR_SOURCES): Promise<Date | null> {
  const [row] = await db
    .select({ at: max(nayaRadarSources.lastAttemptAt) })
    .from(nayaRadarSources)
    .where(inArray(nayaRadarSources.source, sources.map((source) => source.id)));
  return row?.at ? new Date(row.at) : null;
}

/** When "Segarkan" may run again; null when it may now. */
export function refreshAvailableAt(lastAttempt: Date | null, now = new Date()): Date | null {
  if (!lastAttempt) return null;
  const at = new Date(lastAttempt.getTime() + NAYA_RADAR_REFRESH_COOLDOWN_MS);
  return at.getTime() > now.getTime() ? at : null;
}
