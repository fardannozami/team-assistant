import {
  createDbClient,
  holidays,
  holidayOverrides,
  calendarSettings,
  calendarExceptions,
} from "@repo/database";
import { and, asc, count, desc, eq, gte, lte } from "drizzle-orm";
import { audit } from "../auth/index.js";
import { HttpError } from "../../lib/http-error.js";
import {
  dateInTimezone,
  DEFAULT_TIMEZONE,
  normalizePhoneNumber,
  type UpdateHolidayInput,
} from "@repo/shared";

const db = createDbClient(
  process.env.DATABASE_URL ??
    "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const HOLIDAY_API_URL =
  process.env.HOLIDAY_API_URL ?? "https://tanggalmerah.upset.dev/api/holidays";

async function selectCalendarSettings(workspaceId: string) {
  const [row] = await db
    .select()
    .from(calendarSettings)
    .where(eq(calendarSettings.workspaceId, workspaceId))
    .limit(1);
  return row;
}

export async function getCalendarSettings(workspaceId: string) {
  const row = await selectCalendarSettings(workspaceId);
  if (row) return row;
  // createWorkspace seeds this row; fall back for older workspaces. A
  // concurrent insert is fine: conflict on workspaceId, then re-select.
  await db
    .insert(calendarSettings)
    .values({ workspaceId, country: "ID", timezone: DEFAULT_TIMEZONE })
    .onConflictDoNothing({ target: calendarSettings.workspaceId });
  const created = await selectCalendarSettings(workspaceId);
  if (!created) throw new Error("Failed to create calendar settings");
  return created;
}

export async function updateCalendarSettings(
  workspaceId: string,
  patch: {
    country?: string;
    timezone?: string;
    skipWeekends?: boolean;
    skipNationalHolidays?: boolean;
    skipJointHolidays?: boolean;
    config?: unknown;
  },
  actorId?: string | null,
) {
  const existing = await getCalendarSettings(workspaceId);
  const existingId = existing.id;
  const changes: Partial<typeof calendarSettings.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.country !== undefined) changes.country = patch.country;
  if (patch.timezone !== undefined) changes.timezone = patch.timezone;
  if (patch.skipWeekends !== undefined) changes.skipWeekends = patch.skipWeekends;
  if (patch.skipNationalHolidays !== undefined)
    changes.skipNationalHolidays = patch.skipNationalHolidays;
  if (patch.skipJointHolidays !== undefined)
    changes.skipJointHolidays = patch.skipJointHolidays;
  if (patch.config !== undefined) changes.config = patch.config as any;

  const [updated] = await db
    .update(calendarSettings)
    .set(changes)
    .where(
      and(
        eq(calendarSettings.id, existingId),
        eq(calendarSettings.workspaceId, workspaceId),
      ),
    )
    .returning();
  await audit(
    workspaceId,
    actorId ?? null,
    "calendar.settings.update",
    "calendar_settings",
    existingId,
    patch,
  );
  return updated!;
}

const originKey = (date: string, name: string) => `${date}|${name}`;

/**
 * The public holidays as this workspace sees them: its own edits applied, the
 * ones it removed in `hidden`. Every reader goes through here, so an edited
 * holiday counts the same for standups, check-ins, reminders and the assistant.
 */
async function workspaceHolidays(workspaceId: string) {
  const [rows, overrides] = await Promise.all([
    db.select().from(holidays),
    db.select().from(holidayOverrides).where(eq(holidayOverrides.workspaceId, workspaceId)),
  ]);
  const byOrigin = new Map(overrides.map((o) => [originKey(o.originDate, o.originName), o]));
  const visible: (typeof holidays.$inferSelect & { edited: boolean })[] = [];
  const hidden: (typeof holidays.$inferSelect)[] = [];
  for (const row of rows) {
    const own = byOrigin.get(originKey(row.date, row.name));
    if (!own) visible.push({ ...row, edited: false });
    else if (own.hidden) hidden.push(row);
    else visible.push({ ...row, date: own.date, name: own.name, type: own.type, edited: true });
  }
  const byDate = (x: { date: string }, y: { date: string }) => x.date.localeCompare(y.date);
  return { visible: visible.sort(byDate), hidden: hidden.sort(byDate) };
}

export async function listHolidays(workspaceId: string, filters: { year?: number; type?: string } = {}) {
  const { visible, hidden } = await workspaceHolidays(workspaceId);
  const matches = (h: { date: string; type: string }) =>
    (!filters.type || h.type === filters.type) && (!filters.year || h.date.startsWith(`${filters.year}-`));
  return { holidays: visible.filter(matches), hidden: hidden.filter(matches) };
}

export async function listUpcomingHolidays(workspaceId: string, limit = 10, from?: string) {
  const start = from ?? dateInTimezone();
  const { visible } = await workspaceHolidays(workspaceId);
  return visible.filter((h) => h.date >= start).slice(0, limit);
}

async function getPublicHoliday(id: string) {
  const [holiday] = await db.select().from(holidays).where(eq(holidays.id, id)).limit(1);
  // A sync gives every holiday a new id, so a page opened before it holds stale ones.
  if (!holiday) throw new HttpError(404, "Hari libur tidak ditemukan. Muat ulang daftarnya lalu coba lagi.");
  return holiday;
}

const overrideOf = (workspaceId: string, origin: { date: string; name: string }) =>
  and(
    eq(holidayOverrides.workspaceId, workspaceId),
    eq(holidayOverrides.originDate, origin.date),
    eq(holidayOverrides.originName, origin.name),
  );

const holidayFields = (h: UpdateHolidayInput | typeof holidays.$inferSelect) => ({ date: h.date, name: h.name, type: h.type });

/** Changes a public holiday for this workspace only; syncs keep the change. */
export async function updateHoliday(
  workspaceId: string,
  id: string,
  input: UpdateHolidayInput,
  actorId?: string | null,
) {
  const origin = await getPublicHoliday(id);
  const values = { ...holidayFields(input), hidden: false, updatedAt: new Date() };
  await db
    .insert(holidayOverrides)
    .values({ workspaceId, originDate: origin.date, originName: origin.name, ...values })
    .onConflictDoUpdate({
      target: [holidayOverrides.workspaceId, holidayOverrides.originDate, holidayOverrides.originName],
      set: values,
    });
  await audit(workspaceId, actorId ?? null, "holiday.update", "holidays", id, {
    from: holidayFields(origin),
    to: holidayFields(input),
  });
  return { ...origin, ...holidayFields(input), edited: true };
}

/** Removes a public holiday for this workspace only: that day is a workday again. */
export async function hideHoliday(workspaceId: string, id: string, actorId?: string | null) {
  const origin = await getPublicHoliday(id);
  await db
    .insert(holidayOverrides)
    .values({ workspaceId, originDate: origin.date, originName: origin.name, ...holidayFields(origin), hidden: true })
    .onConflictDoUpdate({
      target: [holidayOverrides.workspaceId, holidayOverrides.originDate, holidayOverrides.originName],
      set: { hidden: true, updatedAt: new Date() },
    });
  await audit(workspaceId, actorId ?? null, "holiday.delete", "holidays", id, holidayFields(origin));
}

/** Drops this workspace's edit or removal, back to the public holiday. */
export async function restoreHoliday(workspaceId: string, id: string, actorId?: string | null) {
  const origin = await getPublicHoliday(id);
  const dropped = await db
    .delete(holidayOverrides)
    .where(overrideOf(workspaceId, origin))
    .returning({ id: holidayOverrides.id });
  if (dropped.length) {
    await audit(workspaceId, actorId ?? null, "holiday.restore", "holidays", id, holidayFields(origin));
  }
  return { ...origin, edited: false };
}

/**
 * Holidays are global (public data); `workspaceId` only attributes the audit
 * entry to the workspace that triggered the sync.
 */
function isRealDate(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export async function syncHolidays(
  year: number = new Date().getFullYear(),
  actorId?: string | null,
  workspaceId: string | null = null,
) {
  const url = `${HOLIDAY_API_URL}?year=${year}`;
  let data: unknown[] = [];
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Holiday API failed: ${res.status}`);
    const body = (await res.json()) as any;
    data = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
  } catch (err) {
    // Retain last successful dataset: do not wipe.
    throw new HttpError(400, `Failed to sync holidays: ${(err as Error).message}`);
  }

  // Only well-formed entries of the requested year; anything else is dropped
  // rather than stored (a date outside the year would never be replaced).
  const fresh = data.flatMap((entry: any) => {
    const date = typeof entry?.date === "string" ? entry.date : "";
    if (!date.startsWith(`${year}-`) || !isRealDate(date)) return [];
    const name = String(entry.localName ?? entry.name ?? "Holiday").trim() || "Holiday";
    const isJoint =
      entry.type === "leave" ||
      /cuti bersama/i.test(name) ||
      (Array.isArray(entry.types) && entry.types.includes("Joint"));
    return [{ date, name, type: isJoint ? "joint" : "national", source: url }];
  });

  // The table is shared by every workspace: a broken or empty upstream
  // response must not wipe a year that is already in place.
  const [{ existing } = { existing: 0 }] = await db
    .select({ existing: count() })
    .from(holidays)
    .where(and(gte(holidays.date, `${year}-01-01`), lte(holidays.date, `${year}-12-31`)));
  if (fresh.length === 0) {
    throw new HttpError(400, `Failed to sync holidays: the source returned no holidays for ${year}; existing data kept`);
  }
  if (fresh.length < existing / 2) {
    throw new HttpError(
      400,
      `Failed to sync holidays: the source returned ${fresh.length} holidays for ${year}, far fewer than the ${existing} stored; existing data kept`,
    );
  }

  // Replace both national and joint rows for that year with fresh data,
  // atomically: readers never see an empty year.
  const inserted = await db.transaction(async (tx) => {
    await tx
      .delete(holidays)
      .where(and(gte(holidays.date, `${year}-01-01`), lte(holidays.date, `${year}-12-31`)));
    return tx.insert(holidays).values(fresh).returning();
  });

  await audit(workspaceId, actorId ?? null, "holiday.sync", "holidays", undefined, {
    year,
    count: inserted.length,
    source: url,
  });
  return { year, synced: inserted.length, holidays: inserted };
}

export async function listExceptions(workspaceId: string) {
  return db
    .select()
    .from(calendarExceptions)
    .where(eq(calendarExceptions.workspaceId, workspaceId))
    .orderBy(asc(calendarExceptions.date));
}

export async function createException(
  workspaceId: string,
  input: { date: string; reason?: string; skip?: boolean },
  actorId?: string | null,
) {
  const [created] = await db
    .insert(calendarExceptions)
    .values({
      workspaceId,
      date: input.date,
      reason: input.reason ?? null,
      skip: input.skip ?? true,
    })
    .returning();
  await audit(
    workspaceId,
    actorId ?? null,
    "calendar.exception.create",
    "calendar_exception",
    created!.id,
    input,
  );
  return created!;
}

export async function deleteException(
  workspaceId: string,
  id: string,
  actorId?: string | null,
) {
  const where = and(
    eq(calendarExceptions.id, id),
    eq(calendarExceptions.workspaceId, workspaceId),
  );
  const [existing] = await db
    .select()
    .from(calendarExceptions)
    .where(where)
    .limit(1);
  if (!existing) throw new HttpError(404, "Exception not found");
  await db.delete(calendarExceptions).where(where);
  await audit(
    workspaceId,
    actorId ?? null,
    "calendar.exception.delete",
    "calendar_exception",
    id,
    { date: existing.date },
  );
}

export async function isExcludedDate(
  workspaceId: string,
  date: string,
): Promise<{ excluded: boolean; reason?: string }> {
  const s = await getCalendarSettings(workspaceId);
  const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay();

  // Manual exceptions win over everything else, so a make-up workday on a
  // Saturday (common around cuti bersama) still gets its standup.
  const [exception] = await db
    .select()
    .from(calendarExceptions)
    .where(
      and(
        eq(calendarExceptions.workspaceId, workspaceId),
        eq(calendarExceptions.date, date),
      ),
    )
    // Several for one date: the newest is what the admin meant last.
    .orderBy(desc(calendarExceptions.createdAt))
    .limit(1);
  if (exception) {
    if (exception.skip) return { excluded: true, reason: exception.reason ?? "manual exception" };
    return { excluded: false, reason: exception.reason ?? "manual override (not skipped)" };
  }

  // Weekend check
  if (s.skipWeekends && (dayOfWeek === 0 || dayOfWeek === 6)) {
    return { excluded: true, reason: "weekend" };
  }

  const { visible } = await workspaceHolidays(workspaceId);
  for (const h of visible.filter((h) => h.date === date)) {
    if (h.type === "national" && s.skipNationalHolidays) {
      return { excluded: true, reason: `national holiday: ${h.name}` };
    }
    if (h.type === "joint" && s.skipJointHolidays) {
      return { excluded: true, reason: `joint leave: ${h.name}` };
    }
  }

  return { excluded: false };
}

export async function notifyAdminsBeforeHolidays(
  workspaceId: string,
  daysAhead: number = 7,
) {
  // Lazy import to avoid circular deps
  const { listEmployees } = await import("../employees/service.js");
  const { sendText } = await import("../whatsapp/service.js");

  const today = new Date();
  const end = new Date(today);
  end.setDate(end.getDate() + daysAhead);
  const startStr = dateInTimezone();
  const endStr = dateInTimezone(DEFAULT_TIMEZONE, end);

  const upcoming = (await workspaceHolidays(workspaceId)).visible.filter((h) => h.date >= startStr && h.date <= endStr);

  if (upcoming.length === 0) return { sent: 0, holidays: [] };

  const admins = (await listEmployees(workspaceId, { active: true })).filter(
    (e) => e.roleName && ["Owner", "Admin"].includes(e.roleName),
  );
  let sent = 0;
  const text = [
    `Upcoming holidays (next ${daysAhead} days):`,
    ...upcoming.map((h) => `- ${h.date}: ${h.name} (${h.type})`),
  ].join("\n");

  for (const admin of admins) {
    try {
      await sendText(
        workspaceId,
        `${normalizePhoneNumber(admin.phone)}@s.whatsapp.net`,
        text,
      );
      sent++;
    } catch {
      // ignore
    }
  }
  return { sent, holidays: upcoming };
}