import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { createDbClient, employees } from "@repo/database";
import { requireRole, getRoleName } from "../auth/index.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";
import { claudeFallbackApi } from "./claude-fallback.js";
import { handleAiMessage } from "./service.js";
import { deleteAiSettings, getAiSettings, saveAiSettings, type SaveAiSettingsInput } from "./settings.js";
import { getAiPolicy, getAiUsageSummary, updateAiPolicy, type AiPolicy } from "./policy.js";

const db = createDbClient(
  process.env.DATABASE_URL ??
    "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

export const aiApi = new Hono();

// Claude Code on the host takes the turns the provider could not answer (internal token only).
aiApi.route("/fallback", claudeFallbackApi);

const canChat = requireRole("Owner", "Admin", "Employee");

// Most to least privileged.
const ROLE_ORDER = ["Owner", "Admin", "PM", "Employee"];

/**
 * The login's role and its employee profile's role are set separately and
 * can drift apart; the chat acts with the lesser of the two, so demoting a
 * user also takes away what the assistant would do for them.
 */
function lesserRole(a: string | null, b: string | null): string | null {
  const rank = (r: string | null) => (r === null ? ROLE_ORDER.length : Math.max(ROLE_ORDER.indexOf(r), 0));
  return rank(a) >= rank(b) ? a : b;
}

aiApi.post("/chat", canChat, async (c) => {
  const ws = getWorkspaceId(c);
  const userId = getActorId(c);
  const { message } = await c.req.json<{ message?: string }>();
  if (!message?.trim()) {
    throw new HttpError(400, "message is required");
  }
  if (!userId) {
    throw new HttpError(401, "Unauthorized");
  }

  const [employee] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.userId, userId), eq(employees.workspaceId, ws)))
    .limit(1);
  if (!employee) {
    throw new HttpError(404, "No employee profile is linked to this account");
  }
  if (!employee.isActive) {
    throw new HttpError(403, "Employee profile is inactive");
  }

  const roleName = lesserRole(getActorRole(c), await getRoleName(employee.roleId));
  const reply = await handleAiMessage({
    workspaceId: ws,
    phone: employee.phone,
    body: message.trim(),
    employee,
    roleName,
    channel: "api",
  });

  return c.json({ reply });
});

const canManage = requireRole("Owner", "Admin");

aiApi.get("/settings", canManage, async (c) => c.json(await getAiSettings(getWorkspaceId(c))));

aiApi.put("/settings", canManage, async (c) => {
  const input = await c.req.json<SaveAiSettingsInput>();
  return c.json(await saveAiSettings(getWorkspaceId(c), input, getActorId(c)));
});

aiApi.delete("/settings", canManage, async (c) => c.json(await deleteAiSettings(getWorkspaceId(c), getActorId(c))));

aiApi.get("/policy", canManage, async (c) => {
  const ws = getWorkspaceId(c);
  const [policy, usage] = await Promise.all([getAiPolicy(ws), getAiUsageSummary(ws)]);
  return c.json({ policy, usage });
});

aiApi.put("/policy", canManage, async (c) => {
  const patch = await c.req.json<Partial<AiPolicy>>();
  return c.json({ policy: await updateAiPolicy(getWorkspaceId(c), patch, getActorId(c)) });
});
