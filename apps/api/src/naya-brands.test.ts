/**
 * Brand Bible end to end: who reads and who edits, one default per workspace, the prompt the workers
 * fetch, content that names a brand, and workspace isolation. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-brands.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("brand bible", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  const tokens: Record<string, string> = {};
  const workspaces: string[] = [];

  const req = (who: string, path: string, init: RequestInit = {}) =>
    app.request(`/naya${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${tokens[who]}`, ...init.headers } });
  const internal = (path: string, method = "GET") =>
    app.request(`/naya${path}`, { method, headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaces[0]! } });

  beforeAll(async () => {
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    const { sign } = await import("hono/jwt");
    const { eq } = await import("drizzle-orm");
    for (const name of ["Owner", "Admin", "Manager", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    const roleId = async (name: string) => (await db.select().from(schema.roles).where(eq(schema.roles.name, name)))[0].id;
    for (const [key, role, ws] of [["owner", "Owner", 0], ["pm", "PM", 0], ["manager", "Manager", 0], ["employee", "Employee", 0], ["other", "Owner", 1]] as const) {
      if (!workspaces[ws]) workspaces[ws] = (await schema.createWorkspace(db, { name: `Brands test ${ws}` })).id;
      const [user] = await db.insert(schema.users).values({ workspaceId: workspaces[ws], email: `brands-${key}-${workspaces[ws]}@test.local`, name: key, roleId: await roleId(role) }).returning();
      tokens[key] = await sign({ sub: user.id, role, workspaceId: workspaces[ws] }, process.env.JWT_SECRET ?? "dev-secret-change-me");
    }
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    if (db && workspaces.length) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, workspaces));
  });

  const ids: Record<string, string> = {};
  const digdaya = { name: "Digdaya", tagline: "Orchestrating Visionary Solutions", bannedWords: ["termurah"], claims: [{ claim: "20.000+ pengguna", source: "digdaya.co", status: "allowed" }], colors: ["#1F6FEB"], isDefault: true };

  test("Owner and PM keep brands; Manager reads; Employee does not", async () => {
    expect((await req("manager", "/brands", { method: "POST", body: JSON.stringify(digdaya) })).status).toBe(403);
    const created = await req("owner", "/brands", { method: "POST", body: JSON.stringify(digdaya) });
    expect(created.status).toBe(201);
    const brand = await created.json();
    ids.digdaya = brand.id;
    expect(brand).toMatchObject({ name: "Digdaya", isDefault: true, colors: ["#1F6FEB"] });
    expect(brand.completeness).toBeGreaterThan(0);
    expect((await req("owner", "/brands", { method: "POST", body: JSON.stringify({ name: "Digdaya" }) })).status).toBe(409);

    expect(await (await req("manager", "/brands")).json()).toMatchObject({ canEdit: false, brands: [{ name: "Digdaya" }] });
    expect((await (await req("pm", "/brands")).json()).canEdit).toBe(true);
    const client = await req("pm", "/brands", { method: "POST", body: JSON.stringify({ name: "Klien PM", tagline: "Dibuat PM" }) });
    expect(client.status).toBe(201);
    const { id } = await client.json();
    expect((await req("pm", `/brands/${id}`, { method: "PUT", body: JSON.stringify({ name: "Klien PM", tagline: "Diubah PM" }) })).status).toBe(200);
    expect((await req("pm", `/brands/${id}`, { method: "DELETE" })).status).toBe(200);
    expect((await req("employee", "/brands")).status).toBe(403);
  });

  test("one default per workspace", async () => {
    const created = await (await req("owner", "/brands", { method: "POST", body: JSON.stringify({ name: "Klien Retail", isDefault: true }) })).json();
    ids.retail = created.id;
    const { brands } = await (await req("owner", "/brands")).json();
    expect(brands.map((brand: { name: string; isDefault: boolean }) => [brand.name, brand.isDefault])).toEqual([["Klien Retail", true], ["Digdaya", false]]);
    const updated = await req("owner", `/brands/${ids.digdaya}`, { method: "PUT", body: JSON.stringify({ ...digdaya, isDefault: true }) });
    expect(updated.status).toBe(200);
    expect((await (await req("owner", "/brands")).json()).brands[0].name).toBe("Digdaya");
  });

  test("the workers fetch the prompt with the internal token; another workspace cannot", async () => {
    const res = await internal(`/brands/${ids.digdaya}/prompt`);
    expect(res.status).toBe(200);
    const { prompt } = await res.json();
    expect(prompt).toContain("PANDUAN BRAND: Digdaya");
    expect(prompt).toContain("DILARANG: termurah");
    expect(prompt).toContain("Boleh dipakai: 20.000+ pengguna");
    expect((await req("other", `/brands/${ids.digdaya}/prompt`)).status).toBe(404);
    expect((await req("other", `/brands/${ids.digdaya}`, { method: "PUT", body: JSON.stringify({ name: "x" }) })).status).toBe(404);
  });

  test("content that names a brand carries its bible to the worker", async () => {
    const other = await req("owner", "/videos", { method: "POST", body: JSON.stringify({ kind: "post", topic: "Promo akhir tahun", brandId: "0b7c6f1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e" }) });
    expect(other.status).toBe(400);
    const created = await req("owner", "/videos", { method: "POST", body: JSON.stringify({ kind: "post", topic: "Promo akhir tahun", brandId: ids.digdaya }) });
    expect(created.status).toBe(201);
    const { job } = await (await internal("/videos/claim", "POST")).json();
    expect(job.brandId).toBe(ids.digdaya);
    expect(job.brand.name).toBe("Digdaya");
    expect(job.brand.prompt).toContain("Orchestrating Visionary Solutions");
  });

  test("deleting a brand keeps the content, without the brand", async () => {
    expect((await req("owner", `/brands/${ids.digdaya}`, { method: "DELETE" })).status).toBe(200);
    const { videos } = await (await req("owner", "/videos")).json();
    expect(videos[0].brandId).toBeNull();
    expect((await internal(`/brands/${ids.digdaya}/prompt`)).status).toBe(404);
  });
});
