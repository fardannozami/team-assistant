/**
 * Job Analyzer end to end: who may use it, the worker's claim and finish, tracking, import and
 * workspace isolation. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-jobs.test.ts
 */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("job analyzer", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  let dir: string;
  const tokens: Record<string, string> = {};
  const workspaces: string[] = [];
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  const req = (who: string, path: string, init: RequestInit = {}) =>
    app.request(`/naya/jobs${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${tokens[who]}`, ...init.headers } });
  const worker = (path: string, body: unknown = {}) =>
    app.request(`/naya/jobs${path}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaces[0]! },
    });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "naya-jobs-"));
    process.env.NAYA_JOB_DIR = dir;
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    const { sign } = await import("hono/jwt");
    const { eq } = await import("drizzle-orm");
    for (const name of ["Owner", "Admin", "Manager", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    const roleId = async (name: string) => (await db.select().from(schema.roles).where(eq(schema.roles.name, name)))[0].id;
    const secret = process.env.JWT_SECRET ?? "dev-secret-change-me";
    for (const [key, ws] of [["pm", 0], ["employee", 0], ["other", 1]] as const) {
      if (!workspaces[ws]) workspaces[ws] = (await schema.createWorkspace(db, { name: `Jobs test ${ws}` })).id;
      const role = key === "pm" ? "PM" : key === "employee" ? "Employee" : "Owner";
      const [user] = await db.insert(schema.users).values({ workspaceId: workspaces[ws], email: `jobs-${key}-${workspaces[ws]}@test.local`, name: key, roleId: await roleId(role) }).returning();
      tokens[key] = await sign({ sub: user.id, role, workspaceId: workspaces[ws] }, secret);
    }
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    if (db && workspaces.length) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, workspaces));
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  let id = "";

  test("a PM queues a job with a screenshot; an Employee may not", async () => {
    const body = JSON.stringify({ jobUrl: "https://www.upwork.com/jobs/~01", fields: { title: "Typed title", hireRate: "" }, goal: 3, images: [{ section: "client", dataUrl: png }] });
    expect((await req("employee", "", { method: "POST", body })).status).toBe(403);
    const created = await req("pm", "", { method: "POST", body });
    expect(created.status).toBe(201);
    id = (await created.json()).id;
    expect(await readdir(dir)).toEqual([`${id}-client.png`]);
    expect((await req("pm", "", { method: "POST", body: JSON.stringify({ fields: { title: " " } }) })).status).toBe(400);
  });

  test("another workspace sees nothing of it", async () => {
    expect((await req("other", `/${id}`)).status).toBe(404);
    expect((await (await req("other", "")).json()).jobs).toEqual([]);
    expect((await req("other", `/${id}`, { method: "DELETE" })).status).toBe(404);
  });

  test("the worker claims it with the screenshot and the profile, then reports the analysis", async () => {
    await req("pm", "/settings", { method: "PUT", body: JSON.stringify({ profile: "Senior UI/UX designer" }) });
    expect((await req("pm", "", { method: "GET" })).status).toBe(200);
    const { job } = await (await worker("/claim")).json();
    expect(job).toMatchObject({ id, goal: 3, profile: "Senior UI/UX designer", images: [{ section: "client", mediaType: "image/png" }] });
    expect(job.proposalRules).toContain("120–180 kata");
    expect((await (await worker("/claim")).json()).job).toBeNull();
    const finished = await worker(`/${id}/finish`, {
      status: "done", fields: { title: "Read title", hireRate: "72%" }, platform: "Upwork", score: 74, decision: "APPLY", winChance: "sedang",
      criteria: [{ name: "Skill compatibility", score: 22, max: 25, reason: "Cocok." }], redFlags: ["Rating tidak diketahui."], questions: [], analysis: "## Job Overview", proposal: "Hi there",
    });
    expect(finished.status).toBe(200);
    const detail = await (await req("pm", `/${id}`)).json();
    // What the PM typed wins; what Claude read fills the rest.
    expect(detail).toMatchObject({ status: "done", title: "Typed title", score: 74, decision: "APPLY", winChance: "sedang", proposalText: "Hi there", fields: { title: "Typed title", hireRate: "72%" } });
    expect(detail.result.category).toBe("Layak");
    expect((await worker(`/${id}/finish`, { status: "failed", error: "late" })).status).toBe(409);
  });

  test("tracking a sent proposal dates it today", async () => {
    expect((await req("pm", `/${id}`, { method: "PUT", body: JSON.stringify({ proposalStatus: "Won" }) })).status).toBe(400);
    expect((await req("pm", `/${id}`, { method: "PUT", body: JSON.stringify({ proposalStatus: "Sent", proposalFormat: "Format A - Problem-First" }) })).status).toBe(200);
    const [row] = (await (await req("pm", "")).json()).jobs;
    expect(row).toMatchObject({ proposalStatus: "Sent", proposalFormat: "Format A - Problem-First", sentDate: new Date().toISOString().slice(0, 10) });
  });

  test("the standalone page's export imports once, however often it is imported", async () => {
    const proposals = [{ id: "job-1", status: "Interview", format: "Format B - Portfolio-Led", title: "Old job", sentDate: "2026-10-01", fields: { desc: "Landing page" }, score: { total: 66, details: [{ name: "Budget", score: 10, max: 20, reason: "ok" }], redFlags: [] } }];
    for (let i = 0; i < 2; i++) expect(await (await req("pm", "/import", { method: "POST", body: JSON.stringify({ proposals }) })).json()).toEqual({ saved: 1 });
    const { jobs } = await (await req("pm", "")).json();
    expect(jobs.filter((job: { title: string }) => job.title === "Old job")).toMatchObject([{ status: "done", score: 66, proposalStatus: "Interview", sentDate: "2026-10-01" }]);
    const exported = await (await req("pm", "/export")).json();
    expect(exported.proposals).toHaveLength(2);
    expect(exported.proposals[0].workspaceId).toBeUndefined();
  });

  test("deleting removes the screenshot too", async () => {
    expect((await req("pm", `/${id}`, { method: "DELETE" })).status).toBe(200);
    expect(await readdir(dir)).toEqual([]);
  });
});

describe.skipIf(!url)("WhatsApp accounts follow the PM & Sales position", () => {
  let db: any;
  let schema: typeof import("@repo/database");
  let workspaceId = "";

  beforeAll(async () => {
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    for (const name of ["Owner", "Admin", "Manager", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    workspaceId = (await schema.createWorkspace(db, { name: "Jobs accounts test" })).id;
  });

  afterAll(async () => {
    const { eq } = await import("drizzle-orm");
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  });

  const member = async (phone: string, lead: string | null) => {
    const [row] = await db.insert(schema.employees).values({ workspaceId, name: `Member ${phone}`, phone, lead }).returning();
    return row;
  };
  const roleOf = async (userId: string) => {
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select({ role: schema.roles.name }).from(schema.users).leftJoin(schema.roles, eq(schema.roles.id, schema.users.roleId)).where(eq(schema.users.id, userId));
    return row?.role;
  };

  test("a PM & Sales member gets PM, others Employee; a later PM & Sales raises the account", async () => {
    const { eq } = await import("drizzle-orm");
    const { ensureEmployeeAccount } = await import("./modules/naya/accounts.js");
    const pm = await member("6281300000001", "pm_sales");
    expect(await roleOf((await ensureEmployeeAccount(pm))!)).toBe("PM");

    const dev = await member("6281300000002", "developer");
    const devUser = (await ensureEmployeeAccount(dev))!;
    expect(await roleOf(devUser)).toBe("Employee");
    await db.update(schema.employees).set({ lead: "pm_sales" }).where(eq(schema.employees.id, dev.id));
    expect(await ensureEmployeeAccount({ ...dev, lead: "pm_sales", userId: devUser })).toBe(devUser);
    expect(await roleOf(devUser)).toBe("PM");
  });

  test("linking the PM's Google account to their member makes WhatsApp sign into it", async () => {
    const { eq } = await import("drizzle-orm");
    const { ensureEmployeeAccount } = await import("./modules/naya/accounts.js");
    const { linkUserEmployee } = await import("./modules/users/service.js");
    const [pmRole] = await db.select().from(schema.roles).where(eq(schema.roles.name, "PM"));
    const [adminRole] = await db.select().from(schema.roles).where(eq(schema.roles.name, "Admin"));
    const rina = await member("6281300000005", "pm_sales");
    const whatsapp = (await ensureEmployeeAccount(rina))!;
    const [google] = await db.insert(schema.users).values({ workspaceId, email: `rina-${workspaceId}@test.local`, name: "Rina", roleId: pmRole.id }).returning();
    const [actor] = await db.insert(schema.users).values({ workspaceId, email: `admin-${workspaceId}@test.local`, name: "Admin", roleId: adminRole.id }).returning();

    const { user, replaced } = await linkUserEmployee(workspaceId, google.id, rina.id, { id: actor.id, role: "Admin" });
    expect(user).toMatchObject({ employeeId: rina.id, employeePhone: "6281300000005", viaWhatsApp: false });
    expect(replaced).toBe(whatsapp);
    const [old] = await db.select().from(schema.users).where(eq(schema.users.id, whatsapp));
    expect(old.isActive).toBe(false);
    const [linked] = await db.select().from(schema.employees).where(eq(schema.employees.id, rina.id));
    expect(await ensureEmployeeAccount(linked)).toBe(google.id);
    expect(await roleOf(google.id)).toBe("PM");

    // Unlinking frees the member; an Admin may not link another Admin, nor a WhatsApp-made account.
    expect((await linkUserEmployee(workspaceId, google.id, null, { id: actor.id, role: "Admin" })).user.employeeId).toBeNull();
    const [otherAdmin] = await db.insert(schema.users).values({ workspaceId, email: `admin2-${workspaceId}@test.local`, name: "Admin 2", roleId: adminRole.id }).returning();
    await expect(linkUserEmployee(workspaceId, otherAdmin.id, rina.id, { id: actor.id, role: "Admin" })).rejects.toThrow("Hanya Owner");
    await expect(linkUserEmployee(workspaceId, whatsapp, rina.id, { id: actor.id, role: "Owner" })).rejects.toThrow("WhatsApp");
    expect((await linkUserEmployee(workspaceId, actor.id, rina.id, { id: actor.id, role: "Admin" })).user.employeeId).toBe(rina.id);
  });

  test("a role set in Settings › Users, or a Google account, is left alone", async () => {
    const { eq } = await import("drizzle-orm");
    const { ensureEmployeeAccount } = await import("./modules/naya/accounts.js");
    const [admin] = await db.select().from(schema.roles).where(eq(schema.roles.name, "Admin"));
    const [employee] = await db.select().from(schema.roles).where(eq(schema.roles.name, "Employee"));
    const lead = await member("6281300000003", "pm_sales");
    const [google] = await db.insert(schema.users).values({ workspaceId, email: `google-${workspaceId}@test.local`, name: "G", roleId: employee.id }).returning();
    expect(await ensureEmployeeAccount({ ...lead, userId: google.id })).toBe(google.id);
    expect(await roleOf(google.id)).toBe("Employee");

    const boss = await member("6281300000004", "pm_sales");
    const bossUser = (await ensureEmployeeAccount(boss))!;
    await db.update(schema.users).set({ roleId: admin.id }).where(eq(schema.users.id, bossUser));
    await ensureEmployeeAccount({ ...boss, userId: bossUser });
    expect(await roleOf(bossUser)).toBe("Admin");
  });
});
