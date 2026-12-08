import { Hono } from "hono";
import {
  remindStandupSchema,
  standupDateSchema,
  triggerStandupSchema,
} from "@repo/shared";
import { auditByPerson, requireInternalOrRole, requireRole } from "../auth/index.js";
import { HttpError } from "../../lib/http-error.js";
import { parseWith } from "../../lib/validate.js";
import { getWorkspaceId } from "../../lib/tenant.js";
import {
  listStandupsByDate,
  sendStandupPrompts,
  sendStandupReminders,
  sendStandupSummary,
  closeStandups,
  sendCheckoutPrompts,
} from "./service.js";
import { standupToday } from "./engine.js";

export const standupsApi = new Hono();

const canManage = requireInternalOrRole("Owner", "Admin");
const canView = requireRole("Owner", "Admin", "Manager");

standupsApi.post("/trigger", canManage, async (c) => {
  const input = parseWith(
    triggerStandupSchema,
    await c.req.json().catch(() => ({})),
  );
  const result = await sendStandupPrompts(getWorkspaceId(c), { ...input, force: input.force });
  await auditByPerson(c, "standup.trigger", "standup", undefined, input);
  return c.json(result);
});

standupsApi.post("/reminders", canManage, async (c) => {
  const input = parseWith(
    remindStandupSchema,
    await c.req.json().catch(() => ({})),
  );
  const result = await sendStandupReminders(getWorkspaceId(c), input);
  await auditByPerson(c, "standup.remind", "standup", undefined, input);
  return c.json(result);
});

standupsApi.post("/summary", canManage, async (c) => {
  const input = parseWith(remindStandupSchema, await c.req.json().catch(() => ({})));
  const result = await sendStandupSummary(getWorkspaceId(c), input);
  await auditByPerson(c, "standup.summary", "standup", undefined, input);
  return c.json(result);
});

standupsApi.post("/close", canManage, async (c) => {
  const input = parseWith(remindStandupSchema, await c.req.json().catch(() => ({})));
  const result = await closeStandups(getWorkspaceId(c), input);
  await auditByPerson(c, "standup.close", "standup", undefined, input);
  return c.json(result);
});

standupsApi.post("/checkout", canManage, async (c) => {
  const input = parseWith(triggerStandupSchema, await c.req.json().catch(() => ({})));
  const result = await sendCheckoutPrompts(getWorkspaceId(c), input);
  await auditByPerson(c, "standup.checkout", "standup", undefined, input);
  return c.json(result);
});

standupsApi.get("/", canView, async (c) => {
  const ws = getWorkspaceId(c);
  const date = c.req.query("date") ?? (await standupToday(ws));
  if (!standupDateSchema.safeParse(date).success) {
    throw new HttpError(400, "date must be in YYYY-MM-DD format");
  }
  return c.json({ date, standups: await listStandupsByDate(ws, date) });
});
