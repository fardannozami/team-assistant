/**
 * Settings -> Log aktivitas: Owner/Admin only, one workspace's rows, filters,
 * days in the workspace's timezone and keyset paging. Needs a migrated,
 * disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/audit.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("audit log viewer", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  let signJwt: typeof import("hono/jwt").sign;
  const ws: Record<"a" | "b", { id: string; ownerId: string; owner: string }> = {} as any;
  let manager = "";
  const suffix = Date.now().toString(36);

  const get = async (token: string, query = "") => {
    const res = await app.request(`/audit-logs${query}`, { headers: { authorization: `Bearer ${token}` } });
    return { status: res.status, body: (await res.json()) as any };
  };
  const tokenFor = (user: { id: string; workspaceId: string }, role: string) =>
    signJwt({ sub: user.id, role, workspaceId: user.workspaceId }, process.env.JWT_SECRET ?? "dev-secret-change-me");
  const log = (workspaceId: string, action: string, at: string, extra: Record<string, unknown> = {}) =>
    db.insert(schema.auditLogs).values({ workspaceId, action, createdAt: new Date(at), ...extra });

  beforeAll(async () => {
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    signJwt = (await import("hono/jwt")).sign;
    const { eq } = await import("drizzle-orm");

    for (const name of ["Owner", "Admin", "Manager", "Employee"]) {
      await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    }
    const role = async (name: string) => (await db.select().from(schema.roles).where(eq(schema.roles.name, name)))[0];
    for (const who of ["a", "b"] as const) {
      const workspace = await schema.createWorkspace(db, { name: `Audit test ${who}` });
      const [user] = await db
        .insert(schema.users)
        .values({ workspaceId: workspace.id, email: `owner-${who}-${suffix}@audit.test`, name: `Owner ${who}`, roleId: (await role("Owner")).id })
        .returning();
      ws[who] = { id: workspace.id, ownerId: user.id, owner: await tokenFor(user, "Owner") };
    }
    const [m] = await db
      .insert(schema.users)
      .values({ workspaceId: ws.a.id, email: `manager-${suffix}@audit.test`, name: "Manager a", roleId: (await role("Manager")).id })
      .returning();
    manager = await tokenFor(m, "Manager");

    // 00:30 WIB on 2 March is still 1 March in UTC.
    await log(ws.a.id, "employee.create", "2026-03-01T17:30:00Z", { actorId: ws.a.ownerId, resource: "employee", resourceId: "e-1" });
    await log(ws.a.id, "fee.statement.send", "2026-03-03T03:00:00Z", { metadata: { group: "dev" } });
    await log(ws.a.id, "ai_settings.update", "2026-03-04T03:00:00Z");
    await log(ws.a.id, "ai.unrelated", "2026-03-04T03:00:00Z");
    for (let i = 0; i < 5; i++) await log(ws.a.id, "team.update", "2026-03-05T03:00:00Z");
    await log(ws.b.id, "employee.create", "2026-03-02T03:00:00Z");
    await log(null as any, "holiday.sync", "2026-03-02T03:00:00Z");
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    if (db && ws.a && ws.b) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, [ws.a.id, ws.b.id]));
  });

  test("Owner/Admin only, one workspace, newest first, actor joined", async () => {
    expect((await get(manager)).status).toBe(403);

    const { status, body } = await get(ws.a.owner);
    expect(status).toBe(200);
    // The two rows of 4 March share a timestamp, so their order is by id.
    const actions = body.entries.map((e: any) => e.action);
    expect(actions.slice(0, 5)).toEqual(Array(5).fill("team.update"));
    expect(actions.slice(5, 7).sort()).toEqual(["ai.unrelated", "ai_settings.update"]);
    expect(actions.slice(7)).toEqual(["fee.statement.send", "employee.create"]);
    expect(body.entries.at(-1)).toMatchObject({
      action: "employee.create",
      resource: "employee",
      resourceId: "e-1",
      actor: { id: ws.a.ownerId, name: "Owner a", email: `owner-a-${suffix}@audit.test` },
    });
    expect(body.entries.find((e: any) => e.action === "fee.statement.send")).toMatchObject({ actor: null, metadata: { group: "dev" } });
    expect(body.nextCursor).toBeNull();

    // Workspace B sees only its own row; the global holiday sync is nobody's.
    expect((await get(ws.b.owner)).body.entries.map((e: any) => e.action)).toEqual(["employee.create"]);
  });

  test("filters: area by prefix, actor, resource", async () => {
    expect((await get(ws.a.owner, "?area=ai")).body.entries.map((e: any) => e.action)).toEqual(["ai_settings.update"]);
    expect((await get(ws.a.owner, "?area=fee")).body.entries).toHaveLength(1);
    expect((await get(ws.a.owner, `?actor=${ws.a.ownerId}`)).body.entries.map((e: any) => e.action)).toEqual(["employee.create"]);
    expect((await get(ws.a.owner, "?resource=employee&resourceId=e-1")).body.entries).toHaveLength(1);
    expect((await get(ws.a.owner, "?resource=employee&resourceId=e-2")).body.entries).toHaveLength(0);
  });

  test("days are in the workspace's timezone", async () => {
    const on = async (from: string, to: string) =>
      (await get(ws.a.owner, `?from=${from}&to=${to}`)).body.entries.map((e: any) => e.action);
    expect(await on("2026-03-02", "2026-03-02")).toEqual(["employee.create"]);
    expect(await on("2026-03-01", "2026-03-01")).toEqual([]);
    expect(await on("2026-03-02", "2026-03-03")).toEqual(["fee.statement.send", "employee.create"]);
  });

  test("keyset pages never skip or repeat rows with the same timestamp", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const { body } = await get(ws.a.owner, `?area=team&limit=2${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...body.entries.map((e: any) => e.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  test("fee start date and stopping the bot are logged with who did it", async () => {
    const put = (startDate: string | null) =>
      app.request("/fees/settings", {
        method: "PUT",
        headers: { "content-type": "application/json", authorization: `Bearer ${ws.b.owner}` },
        body: JSON.stringify({ startDate }),
      });
    expect((await put("2026-01-01")).status).toBe(200);
    expect((await put("2026-02-01")).status).toBe(200);
    const fees = (await get(ws.b.owner, "?area=fee")).body.entries;
    expect(fees.map((e: any) => e.metadata)).toEqual([
      { startDate: "2026-02-01", previous: "2026-01-01" },
      { startDate: "2026-01-01", previous: null },
    ]);
    expect(fees[0].actor.id).toBe(ws.b.ownerId);

    const stop = await app.request("/whatsapp/stop", { method: "POST", headers: { authorization: `Bearer ${ws.b.owner}` } });
    expect(stop.status).toBe(200);
    expect((await get(ws.b.owner, "?area=whatsapp")).body.entries).toMatchObject([{ action: "whatsapp.stop", actor: { id: ws.b.ownerId } }]);
  });

  test("rows record where they came from, and the member behind an AI change", async () => {
    // Through the dashboard (the fee test above wrote these).
    const web = (await get(ws.b.owner, "?area=fee")).body.entries;
    expect(web.every((e: any) => e.source === "web" && e.employee === null)).toBe(true);
    expect((await get(ws.b.owner, "?source=web&area=fee")).body.entries).toHaveLength(web.length);

    // Outside any request (the scheduler, startup): the system.
    const { audit } = await import("./modules/auth/index.js");
    await audit(ws.b.id, null, "schedule.trigger", "schedule", "s-1");

    // The AI agent acting for a WhatsApp member who has no dashboard account.
    const [member] = await db
      .insert(schema.employees)
      .values({ workspaceId: ws.b.id, name: "Rina WA", phone: `62811${Date.now().toString().slice(-7)}` })
      .returning();
    const { executeTool } = await import("./modules/ai/tools.js");
    const made = await executeTool("create_team", { name: `Tim AI ${suffix}` }, {
      workspaceId: ws.b.id,
      employee: { ...member, userId: null },
      roleName: "Admin",
      actorId: null,
    });
    expect(made.ok).toBe(true);

    const rows = (await get(ws.b.owner, "?area=team")).body.entries;
    expect(rows).toMatchObject([{ action: "team.create", source: "ai", actor: null, employee: { id: member.id, name: "Rina WA" } }]);
    expect((await get(ws.b.owner, "?area=schedule")).body.entries).toMatchObject([{ source: "system", actor: null, employee: null }]);
    expect((await get(ws.b.owner, "?source=ai")).body.entries).toHaveLength(1);
    expect((await get(ws.b.owner, "?source=nope")).status).toBe(400);
  });

  test("a person running a scheduler job is logged; the scheduler itself is not", async () => {
    const close = (headers: Record<string, string>) =>
      app.request("/standups/close", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ date: "2026-03-02" }) });
    const internal = { "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": ws.b.id };

    expect((await close(internal)).status).toBe(200);
    expect((await get(ws.b.owner, "?area=standup")).body.entries).toEqual([]);

    expect((await close({ authorization: `Bearer ${ws.b.owner}` })).status).toBe(200);
    expect((await get(ws.b.owner, "?area=standup")).body.entries).toMatchObject([
      { action: "standup.close", source: "web", actor: { id: ws.b.ownerId }, metadata: { date: "2026-03-02" } },
    ]);
  });

  test("bad filters are a 400", async () => {
    expect((await get(ws.a.owner, "?area=nope")).status).toBe(400);
    expect((await get(ws.a.owner, "?from=2026-03-05&to=2026-03-01")).status).toBe(400);
    expect((await get(ws.a.owner, "?from=2026-02-30")).status).toBe(400);
    expect((await get(ws.a.owner, "?limit=500")).status).toBe(400);
    expect((await get(ws.a.owner, "?cursor=not-a-uuid")).status).toBe(400);
  });
});
