/**
 * Tenant isolation: two workspaces with overlapping employee phones must never
 * see or change each other's data. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/tenancy.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("tenant isolation", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  const ws: Record<"a" | "b", { id: string; token: string; employeeId: string; scheduleId: string }> = {} as any;
  const phone = "6281200000001";

  const req = (who: "a" | "b", path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${ws[who].token}`, ...init.headers },
    });

  beforeAll(async () => {
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    const { sign } = await import("hono/jwt");
    const { eq } = await import("drizzle-orm");

    for (const name of ["Owner", "Admin", "Employee", "PM"]) {
      await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    }
    const [owner] = await db.select().from(schema.roles).where(eq(schema.roles.name, "Owner"));

    for (const who of ["a", "b"] as const) {
      const workspace = await schema.createWorkspace(db, { name: `Tenancy test ${who}` });
      const [user] = await db
        .insert(schema.users)
        .values({ workspaceId: workspace.id, email: `tenancy-${who}-${workspace.id}@test.local`, name: who, roleId: owner.id })
        .returning();
      const token = await sign({ sub: user.id, role: "Owner", workspaceId: workspace.id }, process.env.JWT_SECRET ?? "dev-secret-change-me");
      ws[who] = { id: workspace.id, token, employeeId: "", scheduleId: "" };

      const created = await req(who, "/employees", { method: "POST", body: JSON.stringify({ name: `Emp ${who}`, phone }) });
      expect(created.status).toBe(201);
      ws[who].employeeId = (await created.json()).id;
      const [schedule] = await db.select().from(schema.schedules).where(eq(schema.schedules.workspaceId, workspace.id));
      ws[who].scheduleId = schedule.id;
    }
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    if (db && ws.a && ws.b) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, [ws.a.id, ws.b.id]));
  });

  test("same phone can exist in both workspaces, list shows only own", async () => {
    for (const who of ["a", "b"] as const) {
      const { employees } = await (await req(who, "/employees")).json();
      expect(employees.map((e: { id: string }) => e.id)).toEqual([ws[who].employeeId]);
    }
  });

  test("cannot read or modify another workspace's employee by id", async () => {
    expect((await req("a", `/employees/${ws.b.employeeId}`)).status).toBe(404);
    expect((await req("a", `/employees/${ws.b.employeeId}`, { method: "PATCH", body: JSON.stringify({ name: "hijack" }) })).status).toBe(404);
    expect((await req("a", `/employees/${ws.b.employeeId}/phone`, { method: "PATCH", body: JSON.stringify({ phone: "6281299999999" }) })).status).toBe(404);
  });

  test("cannot read, change or trigger another workspace's schedule", async () => {
    expect((await req("a", `/schedules/${ws.b.scheduleId}`)).status).toBe(404);
    expect((await req("a", `/schedules/${ws.b.scheduleId}`, { method: "PATCH", body: JSON.stringify({ timeOfDay: "03:00" }) })).status).toBe(404);
    expect((await req("a", `/schedules/${ws.b.scheduleId}/trigger`, { method: "POST" })).status).toBe(404);
    const { schedules } = await (await req("a", "/schedules")).json();
    expect(schedules.map((s: { id: string }) => s.id)).toEqual([ws.a.scheduleId]);
  });

  test("malformed ids, dates and limits are a 400, not a 500", async () => {
    expect((await req("a", "/employees/not-a-uuid")).status).toBe(400);
    expect((await req("a", "/schedules/123", { method: "PATCH", body: JSON.stringify({ timeOfDay: "03:00" }) })).status).toBe(400);
    expect((await req("a", "/reports/daily?date=foo")).status).toBe(400);
    expect((await req("a", "/reports/daily?date=2024-02-31")).status).toBe(400);
    expect((await req("a", "/holidays/check?date=2024-13-45")).status).toBe(400);
    expect((await req("a", "/github/activity?limit=-5")).status).toBe(200);
  });

  test("daily report counts only own members", async () => {
    const report = await (await req("a", "/reports/daily")).json();
    expect(report.total).toBe(1);
  });

  test("inbound phone lookup resolves within the receiving bot's workspace", async () => {
    const { getEmployeeByPhone } = await import("./modules/auth/index.js");
    expect((await getEmployeeByPhone(ws.a.id, phone))?.id).toBe(ws.a.employeeId);
    expect((await getEmployeeByPhone(ws.b.id, `0${phone.slice(2)}`))?.id).toBe(ws.b.employeeId);
  });

  test("internal calls must name a known workspace", async () => {
    const internal = { "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token" };
    expect((await app.request("/standups/trigger", { method: "POST", headers: internal })).status).toBe(400);
    expect(
      (await app.request("/standups/trigger", { method: "POST", headers: { ...internal, "x-workspace-id": crypto.randomUUID() } })).status,
    ).toBe(400);
  });

  test("the internal token is refused when the call came through the reverse proxy", async () => {
    const internal = { "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": ws.a.id };
    expect((await app.request("/standups/trigger", { method: "POST", headers: internal })).status).not.toBe(401);
    expect((await app.request("/standups/trigger", { method: "POST", headers: { ...internal, "x-forwarded-for": "203.0.113.9" } })).status).toBe(401);
    expect((await app.request("/standups/trigger", { method: "POST", headers: { ...internal, forwarded: "for=203.0.113.9" } })).status).toBe(401);
  });

  test("AI keys are per workspace, encrypted, and never returned", async () => {
    const { encryptSecret } = await import("./lib/secrets.js");
    const { resolveAiConfig } = await import("./modules/ai/settings.js");
    const stored = await encryptSecret("sk-test-secret-a1b2");
    expect(stored).not.toContain("sk-test");
    await db.insert(schema.workspaceAiSettings).values({
      workspaceId: ws.a.id,
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      apiKey: stored,
      apiKeyHint: "a1b2",
    });

    const a = await (await req("a", "/ai/settings")).json();
    expect(a.configured).toBe(true);
    expect(a.apiKeyHint).toBe("a1b2");
    expect(JSON.stringify(a)).not.toContain("sk-test");
    expect((await (await req("b", "/ai/settings")).json()).configured).toBe(false);

    expect((await resolveAiConfig(ws.a.id))?.apiKey).toBe("sk-test-secret-a1b2");
    expect(await resolveAiConfig(ws.b.id)).toBeNull();

    // B can't reuse A's stored key, and custom endpoints must be public https.
    const keyless = await req("b", "/ai/settings", { method: "PUT", body: JSON.stringify({ provider: "openai" }) });
    expect(keyless.status).toBe(400);
    const local = await req("a", "/ai/settings", {
      method: "PUT",
      body: JSON.stringify({ provider: "custom", baseUrl: "http://localhost:4000", apiKey: "x" }),
    });
    expect(local.status).toBe(400);

    expect((await req("b", "/ai/settings", { method: "DELETE" })).status).toBe(200);
    expect(await resolveAiConfig(ws.a.id)).not.toBeNull();
  });

  test("admin chat tools resolve, confirm and act only within the workspace", async () => {
    const { prepareTool, executeTool } = await import("./modules/ai/tools.js");
    const { getEmployee } = await import("./modules/employees/service.js");
    const self = (await getEmployee(ws.a.id, ws.a.employeeId))!;
    const admin = { workspaceId: ws.a.id, employee: self as any, roleName: "Admin", actorId: null };
    const member = { ...admin, roleName: "Employee" };
    const run = async (name: string, args: Record<string, unknown>) => {
      const prepared = await prepareTool(name, args, admin);
      if (!prepared?.ok) throw new Error(`${name}: ${prepared ? prepared.error : "not prepared"}`);
      return { prepared, result: await executeTool(name, prepared.args, admin) };
    };

    expect(await prepareTool("add_employee", { name: "X", phone: "08123456789" }, member)).toEqual({
      ok: false,
      error: "Hanya Owner atau Admin yang bisa melakukan ini.",
    });
    // Workspace B's employee is invisible to A.
    expect((await prepareTool("update_employee_phone", { identifier: "Emp b", phone: "0811111111" }, admin))?.ok).toBe(false);

    const added = await run("add_employee", { name: "Budi Chat", phone: "0812 3333 4444" });
    expect(added.prepared.summary).toContain("6281233334444");
    expect(added.result.ok).toBe(true);

    const phone = await run("update_employee_phone", { identifier: "budi", phone: "0857-1111-2222" });
    expect(phone.result.data).toContain("6285711112222");

    await run("create_team", { name: "Tim Chat" });
    const moved = await run("update_employee", { identifier: "Budi Chat", team: "tim chat", role: "Admin" });
    expect(moved.result.data).toContain("Tim Chat");
    expect(moved.result.data).toContain("role Admin");
    expect((await prepareTool("delete_team", { team: "Tim Chat" }, admin))?.ok).toBe(false);

    await run("set_employee_active", { identifier: "Budi Chat", active: false });
    expect((await prepareTool("set_employee_active", { identifier: self.name, active: false }, admin))?.ok).toBe(false);

    const list = await executeTool("list_employees", { status: "all" }, admin);
    expect(list.data).toContain("Budi Chat");
    expect(list.data).toContain("nonaktif");
    expect(list.data).not.toContain("Emp b");

    await run("add_calendar_exception", { date: "2030-01-02", reason: "Outing" });
    expect((await executeTool("list_holidays", {}, admin)).data).toContain("2030-01-02");
    await run("delete_calendar_exception", { date: "2030-01-02" });

    const standup = await run("start_standup", {});
    expect(standup.result.data).toContain("belum terhubung");
  });

  test("employee standup keywords; other messages are left for the AI", async () => {
    const { handleStandupMessage } = await import("./modules/standups/engine.js");
    const { getEmployee } = await import("./modules/employees/service.js");
    const employee = { ...(await getEmployee(ws.b.id, ws.b.employeeId))!, workspaceId: ws.b.id };
    const say = (body: string) => handleStandupMessage({ employee, body, date: "2030-02-01" });

    expect(await say("ganti nomor Wil sekarang")).toBeNull();
    expect(await say("BANTUAN")).toContain("UBAH STANDUP");
    expect(await say("UBAH STANDUP kendala: x")).toContain("Kirim STANDUP");

    // The morning asks only today's plan; "kemarin" comes from the checkout, blockers at checkout.
    const opening = await say("STANDUP");
    expect(opening).toContain("Apa rencanamu hari ini?");
    expect(opening).not.toContain("kemarin?");
    const recorded = await say("integrasi API");
    expect(recorded).toContain("Standup tercatat");
    expect(recorded).toContain("Rencana hari ini: integrasi API");

    // Completed: free text (even with words like "sekarang"/"masalah") is not an edit.
    expect(await say("tolong cek masalah server sekarang")).toBeNull();
    expect(await say("STANDUP")).toContain("sudah tercatat");
    const edited = await say("ubah standup hari ini: integrasi API dan halaman login");
    expect(edited).toContain("Rencana hari ini: integrasi API dan halaman login");
  });

  test("AI policy: employees off by default, limits apply before any model call", async () => {
    // Workspace A has an (unreachable) AI key from the earlier test, so every
    // reply below must come from the policy, never from the provider.
    const { handleAiMessage } = await import("./modules/ai/service.js");
    const { getEmployee } = await import("./modules/employees/service.js");
    const employee = { ...(await getEmployee(ws.a.id, ws.a.employeeId))!, workspaceId: ws.a.id } as any;
    const ask = (body: string, roleName: string) =>
      handleAiMessage({ workspaceId: ws.a.id, phone: employee.phone, body, employee, roleName });

    expect(await ask("ceritakan lelucon", "Employee")).toBeNull();

    const bad = await req("a", "/ai/policy", { method: "PUT", body: JSON.stringify({ employeeDailyLimit: 0 }) });
    expect(bad.status).toBe(400);
    const saved = await req("a", "/ai/policy", {
      method: "PUT",
      body: JSON.stringify({ allowEmployees: true, employeeDailyLimit: 1, workspaceDailyLimit: 2 }),
    });
    expect((await saved.json()).policy).toEqual({ allowEmployees: true, employeeDailyLimit: 1, workspaceDailyLimit: 2 });
    expect((await (await req("b", "/ai/policy")).json()).policy.allowEmployees).toBe(false);

    expect(await ask("x".repeat(1001), "Employee")).toContain("terlalu panjang");

    await db.insert(schema.aiUsageLogs).values({ workspaceId: ws.a.id, employeeId: employee.id, model: "test" });
    expect(await ask("halo", "Employee")).toContain("sudah memakai 1 pesan AI");

    await db.insert(schema.aiUsageLogs).values({ workspaceId: ws.a.id, employeeId: employee.id, model: "test" });
    expect(await ask("halo", "Admin")).toContain("Batas harian asisten AI");

    const { usage } = await (await req("a", "/ai/policy")).json();
    expect(usage.today).toBe(2);
    expect(usage.week[0].messages).toBe(2);
  });

  test("reminders ask for what is missing, admins get a summary, close marks missed", async () => {
    const { sendStandupReminders, sendStandupSummary, closeStandups } = await import("./modules/standups/service.js");
    const { handleStandupMessage } = await import("./modules/standups/engine.js");
    const { createEmployee, getEmployee } = await import("./modules/employees/service.js");
    const { eq } = await import("drizzle-orm");
    const [adminRole] = await db.select().from(schema.roles).where(eq(schema.roles.name, "Admin"));
    const admin = await createEmployee(ws.b.id, { name: "Admin b", phone: "6281200000099", roleId: adminRole.id });
    const employee = { ...(await getEmployee(ws.b.id, ws.b.employeeId))!, workspaceId: ws.b.id };
    const date = "2030-02-04"; // a Monday
    const outbox: { to: string; text: string }[] = [];
    const send = async (jid: string, text: string) => void outbox.push({ to: jid.split("@")[0]!, text });

    // No session yet (e.g. the prompt never arrived): the reminder opens one.
    const first = await sendStandupReminders(ws.b.id, { date, send });
    expect(first).toMatchObject({ sent: 1, created: 1 });
    expect(outbox.map((m) => m.to)).toEqual([phone]); // admins are not reminded
    expect(outbox[0]!.text).toContain("Apa rencanamu hari ini?");
    expect(outbox[0]!.text).not.toContain("kemarin?");

    // A correction of "kemarin" is kept, but today's plan is still what the reminder asks for.
    await handleStandupMessage({ employee, body: "kemarin: rapat klien", date });
    outbox.length = 0;
    await sendStandupReminders(ws.b.id, { date, send });
    expect(outbox[0]!.text).toContain("belum mengirim rencana hari ini");
    expect(outbox[0]!.text).not.toContain("kemarin?");

    outbox.length = 0;
    await sendStandupSummary(ws.b.id, { date, send });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(admin!.phone);
    expect(outbox[0]!.text).toContain("0 dari 1 sudah mengisi");
    // The morning counts only today's plan: without it the standup has not started.
    expect(outbox[0]!.text).toContain("Emp b: belum mulai");

    expect(await closeStandups(ws.b.id, { date })).toMatchObject({ missed: 1 });
    expect(await handleStandupMessage({ employee, body: "hari ini: coding", date })).toBeNull();
    expect(await handleStandupMessage({ employee, body: "STANDUP", date })).toContain("sudah ditutup");
    outbox.length = 0;
    expect((await sendStandupReminders(ws.b.id, { date, send })).sent).toBe(0);
    await sendStandupSummary(ws.b.id, { date, send });
    expect(outbox[0]!.text).toContain("Emp b: tidak mengisi");

    const badClose = await req("b", `/schedules/${ws.b.scheduleId}`, { method: "PATCH", body: JSON.stringify({ closeTime: "08:00" }) });
    expect(badClose.status).toBe(400);
    const ok = await req("b", `/schedules/${ws.b.scheduleId}`, {
      method: "PATCH",
      body: JSON.stringify({ reminderMiddayTime: "12:00", reminderAfternoonTime: "15:00", closeTime: "17:00", summaryTime: "11:00" }),
    });
    const saved = await ok.json();
    expect(saved.closeTime).toBe("17:00");
    expect([saved.reminderMiddayTime, saved.reminderAfternoonTime]).toEqual(["12:00", "15:00"]);
    // Sore before siang, or a reminder after the close, is refused.
    const swapped = await req("b", `/schedules/${ws.b.scheduleId}`, {
      method: "PATCH",
      body: JSON.stringify({ reminderMiddayTime: "15:00", reminderAfternoonTime: "12:00" }),
    });
    expect(swapped.status).toBe(400);
    const afterClose = await req("b", `/schedules/${ws.b.scheduleId}`, {
      method: "PATCH",
      body: JSON.stringify({ reminderAfternoonTime: "17:30" }),
    });
    expect(afterClose.status).toBe(400);
  });

  test("whatsapp status is per workspace and requires auth", async () => {
    expect((await app.request("/whatsapp/status")).status).toBe(401);
    const status = await (await req("a", "/whatsapp/status")).json();
    expect(status.connected).toBe(false);
  });
});

describe("stored phone numbers", () => {
  test("a local 08xx number is stored with Indonesia's country code", async () => {
    const { normalizePhoneNumber, phoneNumberSchema } = await import("@repo/shared");
    const { toValidPhone } = await import("./modules/whatsapp/admin/flows.js");
    expect(phoneNumberSchema.parse("0812-3456-789")).toBe("628123456789");
    expect(phoneNumberSchema.parse("+62 812 3456 789")).toBe("628123456789");
    expect(phoneNumberSchema.parse("14155550123")).toBe("14155550123");
    // WhatsApp admin flows (ADD, CHANGE PHONE) store the same form.
    expect(toValidPhone("08123456789")).toBe("628123456789");
    // Incoming JIDs keep their digits as they are.
    expect(normalizePhoneNumber("628123456789:12@s.whatsapp.net")).toBe("628123456789");
  });
});
