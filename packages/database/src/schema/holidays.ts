import { pgTable, text, timestamp, uuid, boolean, date, jsonb, unique } from "drizzle-orm/pg-core";
import { workspaceRef } from "./workspaces.js";

export const holidays = pgTable("holidays", {
  id: uuid("id").defaultRandom().primaryKey(),
  date: date("date").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(), // national | joint
  source: text("source"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// A workspace's own edit or removal of a public holiday. Keyed by the holiday's
// date and name, not its id: a sync replaces every row of `holidays`.
export const holidayOverrides = pgTable(
  "holiday_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    originDate: date("origin_date").notNull(),
    originName: text("origin_name").notNull(),
    // True: removed for this workspace. The fields below then keep the last edit, unused.
    hidden: boolean("hidden").default(false).notNull(),
    date: date("date").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(), // national | joint
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("holiday_overrides_origin_unique").on(t.workspaceId, t.originDate, t.originName)],
);

// Public holiday data stays global; settings and exceptions are per workspace.
export const calendarSettings = pgTable("calendar_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: workspaceRef().unique(),
  country: text("country").default("ID").notNull(),
  timezone: text("timezone").default("Asia/Jakarta").notNull(),
  skipWeekends: boolean("skip_weekends").default(true).notNull(),
  skipNationalHolidays: boolean("skip_national_holidays").default(true).notNull(),
  skipJointHolidays: boolean("skip_joint_holidays").default(true).notNull(),
  config: jsonb("config"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const calendarExceptions = pgTable("calendar_exceptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: workspaceRef(),
  date: date("date").notNull(),
  reason: text("reason"),
  skip: boolean("skip").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
