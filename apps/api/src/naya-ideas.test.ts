/**
 * Cek Laku end to end: who may use it, the daemon's claim and answer, retry and workspace isolation.
 * Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-ideas.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { nayaIdeaVerdict, nayaSees } from "@repo/shared";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

test("Owner, Admin and PM use Cek Laku", () => {
  expect(["Owner", "Admin", "PM", "Employee", null].map((role) => nayaSees(role, "ideas"))).toEqual([true, true, true, false, false]);
  expect([100, 70, 69, 45, 44, 0].map(nayaIdeaVerdict)).toEqual(["LAKU", "LAKU", "VALIDASI", "VALIDASI", "SULIT", "SULIT"]);
});

describe.skipIf(!url)("cek laku", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  const tokens: Record<string, string> = {};
  const workspaces: string[] = [];
  const input = { idea: "Kopi literan langganan untuk kantor", target: "Kantor kecil di Surabaya" };
  const outcome = { status: "done", score: 58, criteria: [{ name: "Permintaan pasar", score: 25, max: 30, reason: "Sudah banyak yang membayar.", fatal: false }], summary: "Perlu validasi.", advisors: ["April Dunford"], report: "## Sidang" };

  const req = (who: string, path: string, method = "GET", body?: unknown) =>
    app.request(`/naya/ideas${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json", authorization: `Bearer ${tokens[who]}` } });
  const daemon = (path: string, body?: unknown) =>
    app.request(`/naya/ideas${path}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaces[0]! },
    });

  beforeAll(async () => {
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    const { sign } = await import("hono/jwt");
    const { eq } = await import("drizzle-orm");
    for (const [key, role, ws] of [["pm", "PM", 0], ["admin", "Admin", 0], ["owner", "Owner", 0], ["employee", "Employee", 0], ["other", "Owner", 1]] as const) {
      await db.insert(schema.roles).values({ name: role }).onConflictDoNothing();
      const [{ id: roleId }] = await db.select().from(schema.roles).where(eq(schema.roles.name, role));
      if (!workspaces[ws]) workspaces[ws] = (await schema.createWorkspace(db, { name: `Ideas test ${ws}` })).id;
      const [user] = await db.insert(schema.users).values({ workspaceId: workspaces[ws], email: `ideas-${key}-${workspaces[ws]}@test.local`, name: key, roleId }).returning();
      tokens[key] = await sign({ sub: user.id, role, workspaceId: workspaces[ws] }, process.env.JWT_SECRET ?? "dev-secret-change-me");
    }
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    if (db && workspaces.length) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, workspaces));
  });

  let id = "";

  test("PM, Admin and Owner may open it, an Employee may not; both fields are required", async () => {
    for (const who of ["pm", "admin", "owner"]) expect((await req(who, "")).status).toBe(200);
    expect((await req("employee", "")).status).toBe(403);
    expect((await req("employee", "", "POST", input)).status).toBe(403);
    expect((await req("pm", "", "POST", { ...input, target: " " })).status).toBe(400);
    expect((await req("pm", "", "POST", { ...input, idea: "kopi" })).status).toBe(400);
    const created = await req("pm", "", "POST", input);
    expect(created.status).toBe(201);
    id = (await created.json()).id;
  });

  test("another workspace, and people on the daemon's routes, are turned away", async () => {
    expect((await req("other", `/${id}`)).status).toBe(404);
    expect((await req("other", `/${id}`, "DELETE")).status).toBe(404);
    expect((await (await req("other", "")).json()).checks).toEqual([]);
    expect((await req("owner", "/next")).status).toBe(403);
    expect((await req("owner", `/${id}/answer`, "POST", outcome)).status).toBe(403);
  });

  test("the daemon claims it once and answers it once", async () => {
    expect((await daemon(`/${id}/answer`, outcome)).status).toBe(409);
    expect((await (await daemon("/next")).json()).check).toEqual({ id, ...input });
    expect((await (await daemon("/next")).json()).check).toBeNull();
    expect((await req("pm", `/${id}`, "DELETE")).status).toBe(409);
    expect((await req("pm", `/${id}/retry`, "POST")).status).toBe(409);
    expect((await daemon(`/${id}/answer`, { ...outcome, score: 101 })).status).toBe(400);
    expect((await daemon(`/${id}/answer`, outcome)).status).toBe(200);
    expect((await daemon(`/${id}/answer`, outcome)).status).toBe(409);
    expect(await (await req("admin", `/${id}`)).json()).toMatchObject({ ...input, ...outcome, createdBy: "pm", error: null });
    expect((await (await req("owner", "")).json()).checks).toMatchObject([{ id, status: "done", score: 58 }]);
  });

  test("a retry left running by a dead daemon is failed, then can be deleted", async () => {
    const { eq } = await import("drizzle-orm");
    expect((await req("pm", `/${id}/retry`, "POST")).status).toBe(200);
    expect((await (await daemon("/next")).json()).check.id).toBe(id);
    await db.update(schema.nayaIdeaChecks).set({ startedAt: new Date(Date.now() - 21 * 60_000) }).where(eq(schema.nayaIdeaChecks.id, id));
    expect((await (await daemon("/next")).json()).check).toBeNull();
    const row = await (await req("pm", `/${id}`)).json();
    expect(row.status).toBe("failed");
    expect(row.error).toContain("Cek ulang");
    expect((await req("pm", `/${id}`, "DELETE")).status).toBe(200);
    expect((await req("pm", `/${id}`)).status).toBe(404);
  });

  test("without a daemon, people can still retry and delete what it left running", async () => {
    const { eq } = await import("drizzle-orm");
    const orphan = async () => {
      const created = (await (await req("pm", "", "POST", input)).json()).id;
      await db.update(schema.nayaIdeaChecks).set({ status: "running", startedAt: new Date(Date.now() - 21 * 60_000) }).where(eq(schema.nayaIdeaChecks.id, created));
      return created;
    };
    const listed = await orphan();
    expect((await (await req("pm", "")).json()).checks).toMatchObject([{ id: listed, status: "failed" }]);
    expect((await req("pm", `/${listed}`, "DELETE")).status).toBe(200);
    const again = await orphan();
    expect((await req("pm", `/${again}/retry`, "POST")).status).toBe(200);
    expect((await req("pm", `/${again}`, "DELETE")).status).toBe(200);
    expect((await req("pm", `/${await orphan()}`, "DELETE")).status).toBe(200);
  });

  test("a poll its daemon hung up on claims nothing", async () => {
    // A real server, so the signal is the one Bun raises when the connection drops.
    let served: Promise<Response> | undefined;
    const server = Bun.serve({ port: 0, fetch: (request) => (served = Promise.resolve(app.fetch(request))) });
    const gone = new AbortController();
    const poll = fetch(`http://localhost:${server.port}/naya/ideas/next?wait=3`, {
      signal: gone.signal,
      headers: { "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaces[0]! },
    }).catch(() => null);
    await Bun.sleep(300);
    gone.abort();
    await poll;
    await Bun.sleep(100);
    const created = (await (await req("pm", "", "POST", input)).json()).id;
    expect(served).toBeDefined();
    await served;
    expect((await (await req("pm", `/${created}`)).json()).status).toBe("queued");
    expect((await req("pm", `/${created}`, "DELETE")).status).toBe(200);
    await server.stop(true);
  });

  test("at most five wait per workspace", async () => {
    const statuses = await Promise.all(Array.from({ length: 7 }, async () => (await req("pm", "", "POST", input)).status));
    expect(statuses.sort()).toEqual([201, 201, 201, 201, 201, 409, 409]);
  });
});
