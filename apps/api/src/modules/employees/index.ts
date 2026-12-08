import { Hono } from "hono";
import {
  createEmployeeSchema,
  isAdminRole,
  updateEmployeePhoneSchema,
  updateEmployeeSchema,
} from "@repo/shared";
import { auditByPerson, requireRole } from "../auth/index.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getWorkspaceId } from "../../lib/tenant.js";
import { parseWith } from "../../lib/validate.js";
import {
  createEmployee,
  deleteEmployee,
  getEmployee,
  getEmployeeStandupHistory,
  listEmployees,
  updateEmployee,
  updateEmployeePhone,
  type EmployeeRecord,
} from "./service.js";
import { onboardNewMember, sendOnboarding } from "./onboarding.js";
import { applyGithubLogin, resolveGithubLogin } from "../github/service.js";
import { buildAdminWelcomeText } from "../whatsapp/admin.js";
import { sendText } from "../whatsapp/service.js";

export const employeesApi = new Hono();

const canManage = requireRole("Owner", "Admin");
const canView = requireRole("Owner", "Admin", "Manager");

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";

// Fire-and-forget: a disconnected bot must not fail the dashboard request.
function welcomeNewAdmin(
  workspaceId: string,
  before: EmployeeRecord | null | undefined,
  after: EmployeeRecord | null | undefined,
) {
  if (!after?.isActive || !isAdminRole(after.roleName)) return;
  if (before && isAdminRole(before.roleName)) return;
  const text = buildAdminWelcomeText(after.name, after.roleName!, WEB_URL);
  sendText(workspaceId, `${after.phone}@s.whatsapp.net`, text).catch((error) =>
    console.error("Failed to send admin welcome to", after.phone, error),
  );
}

employeesApi.get("/", canView, async (c) => {
  const activeParam = c.req.query("active");
  const rows = await listEmployees(getWorkspaceId(c), {
    teamId: c.req.query("teamId"),
    roleId: c.req.query("roleId"),
    search: c.req.query("search"),
    active:
      activeParam === "true" ? true : activeParam === "false" ? false : undefined,
  });
  return c.json({ employees: rows });
});

employeesApi.post("/", canManage, async (c) => {
  const { githubLogin, ...input } = parseWith(createEmployeeSchema, await c.req.json());
  // Checked before creating, so a bad username doesn't leave a half-made member.
  const github = githubLogin?.trim() ? await resolveGithubLogin(getWorkspaceId(c), githubLogin, null) : null;
  const employee = await createEmployee(
    getWorkspaceId(c),
    input,
    getActorId(c),
  );
  if (github && employee) await applyGithubLogin(getWorkspaceId(c), employee.id, github, getActorId(c));
  // The onboarding covers what the admin welcome says, so a new admin gets only the onboarding.
  onboardNewMember(getWorkspaceId(c), employee);
  return c.json(employee, 201);
});

// Each active member gets, on WhatsApp, what their role can do; sent by hand, 5 s apart.
employeesApi.post("/onboarding", canManage, async (c) => {
  const result = await sendOnboarding(getWorkspaceId(c));
  await auditByPerson(c, "employee.onboarding", "employee", undefined, { queued: result.queued, groups: result.groups });
  return c.json(result, 202);
});

employeesApi.get("/:id/standups", canView, async (c) => {
  return c.json(await getEmployeeStandupHistory(getWorkspaceId(c), c.req.param("id")));
});

employeesApi.patch("/:id/phone", canManage, async (c) => {
  const { phone } = parseWith(
    updateEmployeePhoneSchema,
    await c.req.json(),
  );
  const employee = await updateEmployeePhone(
    getWorkspaceId(c),
    c.req.param("id"),
    phone,
    getActorId(c),
  );
  return c.json(employee);
});

employeesApi.get("/:id", canView, async (c) => {
  const employee = await getEmployee(getWorkspaceId(c), c.req.param("id"));
  if (!employee) throw new HttpError(404, "Employee not found");
  return c.json(employee);
});

employeesApi.patch("/:id", canManage, async (c) => {
  const input = parseWith(updateEmployeeSchema, await c.req.json());
  const before = await getEmployee(getWorkspaceId(c), c.req.param("id"));
  const employee = await updateEmployee(
    getWorkspaceId(c),
    c.req.param("id"),
    input,
    getActorId(c),
  );
  welcomeNewAdmin(getWorkspaceId(c), before, employee);
  return c.json(employee);
});

employeesApi.delete("/:id", canManage, async (c) => {
  await deleteEmployee(getWorkspaceId(c), c.req.param("id"), getActorId(c));
  return c.json({ deleted: true });
});
