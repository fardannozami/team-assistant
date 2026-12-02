import { createDbClient, schedules } from "@repo/database";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { STANDUP_SCHEDULE_NAME } from "@repo/shared";
import { schedulerQueue } from "../../lib/queue.js";
import { HttpError } from "../../lib/http-error.js";
import { audit } from "../auth/index.js";
import type { CreateScheduleInput, UpdateScheduleInput } from "@repo/shared";

const db = createDbClient(
  process.env.DATABASE_URL ??
    "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

function assertValidTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new HttpError(400, `Unknown time zone: ${timezone}`);
  }
}

type DayTimes = {
  timeOfDay: string | null;
  closeTime?: string | null;
  summaryTime?: string | null;
  reminderMiddayTime?: string | null;
  reminderAfternoonTime?: string | null;
};

/**
 * Close, summary and reminder times only make sense after the prompt, on the
 * same day; reminders also before the close, siang before sore.
 */
function assertDayOrder(s: DayTimes) {
  if (!s.timeOfDay) return;
  if (s.closeTime && s.closeTime <= s.timeOfDay) {
    throw new HttpError(400, `Jam tutup (${s.closeTime}) harus setelah jam standup (${s.timeOfDay}).`);
  }
  if (s.summaryTime && s.summaryTime <= s.timeOfDay) {
    throw new HttpError(400, `Jam ringkasan (${s.summaryTime}) harus setelah jam standup (${s.timeOfDay}).`);
  }
  for (const [label, time] of [
    ["siang", s.reminderMiddayTime],
    ["sore", s.reminderAfternoonTime],
  ] as const) {
    if (!time) continue;
    if (time <= s.timeOfDay) {
      throw new HttpError(400, `Pengingat ${label} (${time}) harus setelah jam standup (${s.timeOfDay}).`);
    }
    if (s.closeTime && time >= s.closeTime) {
      throw new HttpError(400, `Pengingat ${label} (${time}) harus sebelum jam tutup (${s.closeTime}).`);
    }
  }
  if (s.reminderMiddayTime && s.reminderAfternoonTime && s.reminderAfternoonTime <= s.reminderMiddayTime) {
    throw new HttpError(400, `Pengingat sore (${s.reminderAfternoonTime}) harus setelah pengingat siang (${s.reminderMiddayTime}).`);
  }
}

/**
 * One active standup schedule per workspace. Every schedule's prompt,
 * reminder, close and summary act on all standup targets, so a second one
 * would close the first one's day early and message everyone twice.
 */
async function assertNoOtherActive(workspaceId: string, exceptId?: string) {
  const [other] = await db
    .select({ id: schedules.id, name: schedules.name })
    .from(schedules)
    .where(
      and(
        eq(schedules.workspaceId, workspaceId),
        eq(schedules.isActive, true),
        exceptId ? ne(schedules.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (other) {
    throw new HttpError(
      409,
      `Jadwal "${other.name}" masih aktif. Satu workspace hanya bisa punya satu jadwal standup aktif; ubah atau nonaktifkan jadwal itu dulu.`,
    );
  }
}

function scheduleWhere(workspaceId: string, id: string) {
  return and(eq(schedules.id, id), eq(schedules.workspaceId, workspaceId));
}

export async function listSchedules(workspaceId: string) {
  return db
    .select()
    .from(schedules)
    .where(eq(schedules.workspaceId, workspaceId))
    .orderBy(asc(schedules.name));
}

export async function getSchedule(workspaceId: string, id: string) {
  const [schedule] = await db
    .select()
    .from(schedules)
    .where(scheduleWhere(workspaceId, id))
    .limit(1);
  if (!schedule) throw new HttpError(404, "Schedule not found");
  return schedule;
}

export async function createSchedule(
  workspaceId: string,
  input: CreateScheduleInput,
  actorId?: string | null,
) {
  assertValidTimezone(input.timezone ?? "Asia/Jakarta");
  assertDayOrder(input);
  await assertNoOtherActive(workspaceId);

  const [created] = await db
    .insert(schedules)
    .values({
      workspaceId,
      name: input.name,
      timeOfDay: input.timeOfDay,
      weekdays: input.weekdays,
      timezone: input.timezone ?? "Asia/Jakarta",
      reminderMiddayTime: input.reminderMiddayTime ?? null,
      reminderAfternoonTime: input.reminderAfternoonTime ?? null,
      closeTime: input.closeTime ?? null,
      summaryTime: input.summaryTime ?? null,
      isActive: true,
    })
    .onConflictDoNothing({ target: [schedules.workspaceId, schedules.name] })
    .returning();

  if (!created) {
    throw new HttpError(409, `Schedule "${input.name}" already exists`);
  }

  await audit(
    workspaceId,
    actorId ?? null,
    "schedule.create",
    "schedule",
    created.id,
    {
      name: input.name,
      timeOfDay: input.timeOfDay,
      weekdays: input.weekdays,
      timezone: created.timezone,
    },
  );

  return created;
}

export async function updateSchedule(
  workspaceId: string,
  id: string,
  input: UpdateScheduleInput,
  actorId?: string | null,
) {
  const existing = await getSchedule(workspaceId, id);
  if (input.timezone) assertValidTimezone(input.timezone);
  assertDayOrder({
    timeOfDay: input.timeOfDay ?? existing.timeOfDay,
    closeTime: input.closeTime === undefined ? existing.closeTime : input.closeTime,
    summaryTime: input.summaryTime === undefined ? existing.summaryTime : input.summaryTime,
    reminderMiddayTime:
      input.reminderMiddayTime === undefined ? existing.reminderMiddayTime : input.reminderMiddayTime,
    reminderAfternoonTime:
      input.reminderAfternoonTime === undefined ? existing.reminderAfternoonTime : input.reminderAfternoonTime,
  });
  if (input.isActive === true && !existing.isActive) await assertNoOtherActive(workspaceId, id);

  const changes: Partial<typeof schedules.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) changes.name = input.name;
  if (input.timeOfDay !== undefined) changes.timeOfDay = input.timeOfDay;
  if (input.weekdays !== undefined) changes.weekdays = input.weekdays;
  if (input.timezone !== undefined) changes.timezone = input.timezone;
  if (input.reminderMiddayTime !== undefined) changes.reminderMiddayTime = input.reminderMiddayTime;
  if (input.reminderAfternoonTime !== undefined) changes.reminderAfternoonTime = input.reminderAfternoonTime;
  if (input.closeTime !== undefined) changes.closeTime = input.closeTime;
  if (input.summaryTime !== undefined) changes.summaryTime = input.summaryTime;
  if (input.isActive !== undefined) changes.isActive = input.isActive;

  try {
    const [updated] = await db
      .update(schedules)
      .set(changes)
      .where(scheduleWhere(workspaceId, id))
      .returning();
    if (!updated) throw new Error("Failed to update schedule");
    await audit(
      workspaceId,
      actorId ?? null,
      "schedule.update",
      "schedule",
      id,
      input,
    );
    return updated;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "23505"
    ) {
      throw new HttpError(409, `Schedule "${input.name}" already exists`);
    }
    throw error;
  }
}

export async function deleteSchedule(
  workspaceId: string,
  id: string,
  actorId?: string | null,
) {
  const existing = await getSchedule(workspaceId, id);
  await db.delete(schedules).where(scheduleWhere(workspaceId, id));
  await audit(workspaceId, actorId ?? null, "schedule.delete", "schedule", id, {
    name: existing.name,
  });
}

const JOB_ATTEMPTS = Number(process.env.SCHEDULER_JOB_ATTEMPTS ?? 3);
const JOB_BACKOFF_MS = Number(process.env.SCHEDULER_BACKOFF_MS ?? 30_000);

/**
 * SCH-007: enqueue the schedule's job right now. The worker executes it with
 * its own idempotency + execution history, so this is safe to call anytime.
 */
export async function triggerSchedule(
  workspaceId: string,
  id: string,
  actorId?: string | null,
) {
  const schedule = await getSchedule(workspaceId, id);

  await schedulerQueue.add(
    `standup-prompts:${schedule.id}`,
    { scheduleId: schedule.id, workspaceId, manual: true },
    {
      attempts: JOB_ATTEMPTS,
      backoff: { type: "exponential", delay: JOB_BACKOFF_MS },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  );

  await audit(workspaceId, actorId ?? null, "schedule.trigger", "schedule", id, {
    name: schedule.name,
  });

  return { queued: true, scheduleId: schedule.id };
}

/**
 * Admin-facing helper (WhatsApp `SET SCHEDULE` / `SET REMINDER`): update the
 * standup schedule, creating the default row when it does not exist yet.
 */
export async function upsertStandupSchedule(
  workspaceId: string,
  patch: {
    timeOfDay?: string;
    weekdays?: number[];
    timezone?: string;
    reminderMiddayTime?: string | null;
    reminderAfternoonTime?: string | null;
    isActive?: boolean;
  },
  actorId?: string | null,
) {
  // The active schedule first (it may be made on the web under another name):
  // only one can be active and it is the one firing, so editing a paused
  // "standup" row instead would change nothing. Else the default row.
  const [existing] = await db
    .select()
    .from(schedules)
    .where(eq(schedules.workspaceId, workspaceId))
    .orderBy(
      desc(schedules.isActive),
      desc(eq(schedules.name, STANDUP_SCHEDULE_NAME)),
      asc(schedules.createdAt),
    )
    .limit(1)
    .then((rows) => rows.filter((s) => s.name === STANDUP_SCHEDULE_NAME || s.isActive));

  if (!existing) {
    return createSchedule(
      workspaceId,
      {
        name: STANDUP_SCHEDULE_NAME,
        timeOfDay: patch.timeOfDay ?? "09:00",
        weekdays: patch.weekdays ?? [1, 2, 3, 4, 5],
        timezone: patch.timezone,
        reminderMiddayTime: patch.reminderMiddayTime === undefined ? "12:00" : patch.reminderMiddayTime,
        reminderAfternoonTime: patch.reminderAfternoonTime === undefined ? "15:00" : patch.reminderAfternoonTime,
      },
      actorId,
    );
  }

  return updateSchedule(
    workspaceId,
    existing.id,
    {
      timeOfDay: patch.timeOfDay,
      weekdays: patch.weekdays,
      timezone: patch.timezone,
      reminderMiddayTime: patch.reminderMiddayTime,
      reminderAfternoonTime: patch.reminderAfternoonTime,
      isActive: patch.isActive,
    },
    actorId,
  );
}
