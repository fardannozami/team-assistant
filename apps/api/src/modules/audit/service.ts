import { auditLogs, calendarSettings, createDbClient, employees, users } from "@repo/database";
import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { AUDIT_AREAS, DEFAULT_TIMEZONE, type AuditLogQuery, type AuditSource } from "@repo/shared";

const db = createDbClient(
  process.env.DATABASE_URL ??
    "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

export type AuditLogEntry = {
  id: string;
  action: string;
  resource: string | null;
  resourceId: string | null;
  metadata: unknown;
  createdAt: Date;
  /** Null on rows written before sources were recorded. */
  source: AuditSource | null;
  actor: { id: string; name: string | null; email: string } | null;
  /** The team member behind a WhatsApp message or AI tool call, also when they have no dashboard account. */
  employee: { id: string; name: string } | null;
};

async function workspaceTimezone(workspaceId: string): Promise<string> {
  const [row] = await db
    .select({ timezone: calendarSettings.timezone })
    .from(calendarSettings)
    .where(eq(calendarSettings.workspaceId, workspaceId))
    .limit(1);
  return row?.timezone ?? DEFAULT_TIMEZONE;
}

/**
 * A workspace's audit rows, newest first. Global rows (no workspace, e.g. the
 * shared holiday sync) are left out. Pages by keyset: `cursor` is the last id
 * of the previous page, compared on (created_at, id) so equal timestamps and
 * microsecond precision never skip or repeat a row.
 */
export async function listAuditLogs(
  workspaceId: string,
  query: AuditLogQuery,
): Promise<{ entries: AuditLogEntry[]; nextCursor: string | null }> {
  const where: (SQL | undefined)[] = [eq(auditLogs.workspaceId, workspaceId)];
  if (query.from || query.to) {
    const tz = await workspaceTimezone(workspaceId);
    if (query.from) where.push(sql`${auditLogs.createdAt} >= (${query.from}::date::timestamp at time zone ${tz})`);
    if (query.to) where.push(sql`${auditLogs.createdAt} < ((${query.to}::date + 1)::timestamp at time zone ${tz})`);
  }
  if (query.actor) where.push(eq(auditLogs.actorId, query.actor));
  if (query.source) where.push(eq(auditLogs.source, query.source));
  if (query.area) {
    where.push(or(...AUDIT_AREAS[query.area].prefixes.map((p) => sql`starts_with(${auditLogs.action}, ${p})`)));
  }
  if (query.resource) where.push(eq(auditLogs.resource, query.resource));
  if (query.resourceId) where.push(eq(auditLogs.resourceId, query.resourceId));
  if (query.cursor) {
    where.push(
      sql`(${auditLogs.createdAt}, ${auditLogs.id}) < (select created_at, id from audit_logs where id = ${query.cursor} and workspace_id = ${workspaceId})`,
    );
  }

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      resource: auditLogs.resource,
      resourceId: auditLogs.resourceId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
      source: auditLogs.source,
      employeeId: employees.id,
      employeeName: employees.name,
      actorId: auditLogs.actorId,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .leftJoin(employees, eq(employees.id, auditLogs.actorEmployeeId))
    .where(and(...where))
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(query.limit + 1);

  const page = rows.slice(0, query.limit);
  return {
    entries: page.map(({ actorId, actorName, actorEmail, employeeId, employeeName, ...row }) => ({
      ...row,
      source: row.source as AuditSource | null,
      actor: actorId && actorEmail ? { id: actorId, name: actorName, email: actorEmail } : null,
      employee: employeeId && employeeName ? { id: employeeId, name: employeeName } : null,
    })),
    nextCursor: rows.length > query.limit ? page[page.length - 1]!.id : null,
  };
}
