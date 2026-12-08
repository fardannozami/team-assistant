import { Hono } from "hono";
import { auditLogQuerySchema } from "@repo/shared";
import { requireRole } from "../auth/index.js";
import { parseWith } from "../../lib/validate.js";
import { getWorkspaceId } from "../../lib/tenant.js";
import { listAuditLogs } from "./service.js";

// Settings -> Log aktivitas. Rows include role changes and fees: Owner and Admin only.
export const auditApi = new Hono();

auditApi.get("/", requireRole("Owner", "Admin"), async (c) => {
  const query = parseWith(auditLogQuerySchema, c.req.query());
  return c.json(await listAuditLogs(getWorkspaceId(c), query));
});
