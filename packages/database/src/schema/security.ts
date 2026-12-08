import { pgTable, text, timestamp, uuid, jsonb, index } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { employees } from "./employees.js";
import { workspaces } from "./workspaces.js";

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Null for global actions (e.g. public holiday sync).
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id),
    // The team member behind a WhatsApp message or AI tool call; names the actor when actor_id is null.
    actorEmployeeId: uuid("actor_employee_id").references(() => employees.id, { onDelete: "set null" }),
    // web | whatsapp | ai | mcp | system (AUDIT_SOURCES); null on rows older than the column.
    source: text("source"),
    action: text("action").notNull(),
    resource: text("resource"),
    resourceId: text("resource_id"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  // Settings -> Log aktivitas: a workspace's rows, newest first.
  (t) => [index("audit_logs_workspace_created_idx").on(t.workspaceId, t.createdAt, t.id)],
);
