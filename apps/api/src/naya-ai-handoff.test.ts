/**
 * Handing an AI assistant chat over to Naya: a card on the Kanban (send_naya_task) or content on
 * the Konten page (create_naya_content), prepared for YES/NO and run after it. Against a fake
 * hermes-bridge. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-ai-handoff.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("handing a chat over to Naya", () => {
  let db: any;
  let schema: typeof import("@repo/database");
  let tools: typeof import("./modules/ai/tools.js");
  let server: ReturnType<typeof Bun.serve>;
  let workspaceId: string;
  const instructed: Record<string, unknown>[] = [];
  const env = { ...process.env };

  beforeAll(async () => {
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (request.method === "POST" && path === "/tasks") {
          instructed.push((await request.json()) as Record<string, unknown>);
          return Response.json({ id: `t_ai${instructed.length}`, board: "default" });
        }
        return Response.json({ error: "not faked" }, { status: 404 });
      },
    });
    Object.assign(process.env, { HERMES_BRIDGE_URL: `http://127.0.0.1:${server.port}`, BRIDGE_TOKEN: "test", NAYA_WEB_URL: "https://naya.test" });
    delete process.env.OPERATOR_WORKSPACE_ID;

    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    tools = await import("./modules/ai/tools.js");
    for (const name of ["Owner", "Admin", "Manager", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    workspaceId = (await schema.createWorkspace(db, { name: "Naya handoff test" })).id;
    await db.insert(schema.nayaBrands).values({ workspaceId, name: "Digdaya", bible: { name: "Digdaya" }, isDefault: true });
  });

  afterAll(async () => {
    server?.stop(true);
    const { eq } = await import("drizzle-orm");
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    process.env = env;
  });

  /** A member whose Naya account has this web role (as an admin set it in Settings › Users). */
  const member = async (phone: string, role: string) => {
    const { eq } = await import("drizzle-orm");
    const [roleRow] = await db.select().from(schema.roles).where(eq(schema.roles.name, role));
    const [user] = await db.insert(schema.users).values({ workspaceId, email: `${phone}@test.local`, name: `User ${phone}`, roleId: roleRow.id }).returning();
    const [employee] = await db.insert(schema.employees).values({ workspaceId, name: `Member ${phone}`, phone, userId: user.id, roleId: roleRow.id }).returning();
    return { workspaceId, employee, roleName: role, actorId: user.id };
  };

  test("an admin sends the discussed idea to the Kanban after YES, in the default brand", async () => {
    const admin = await member("6281500000001", "Admin");
    const prepared = await tools.prepareTool("send_naya_task", { title: "Konten IG: AI makin canggih", details: "Carousel 5 slide untuk Instagram" }, admin);
    expect(prepared).toMatchObject({ ok: true, args: { title: "Konten IG: AI makin canggih", body: "Carousel 5 slide untuk Instagram" } });
    if (!prepared?.ok) throw new Error("not prepared");
    expect(prepared.summary).toContain("Brand: Digdaya");
    expect(instructed).toHaveLength(0);

    const result = await tools.executeTool("send_naya_task", prepared.args, admin);
    expect(result.ok).toBe(true);
    expect(result.data).toContain("Tugas terkirim ke tim AI Naya");
    expect(result.data).toContain(encodeURIComponent("/my-tasks/default/t_ai1"));
    expect(instructed[0]).toMatchObject({ title: "Konten IG: AI makin canggih" });
    expect(String(instructed[0]!.body)).toMatch(/^Carousel 5 slide untuk Instagram\n\nBrand: Digdaya \[brand:/);
  });

  test("a PM may send a task but not make content; an employee neither", async () => {
    const pm = await member("6281500000002", "PM");
    expect((await tools.prepareTool("send_naya_task", { title: "Riset kompetitor", details: "" }, pm))?.ok).toBe(true);
    expect(await tools.prepareTool("create_naya_content", { kind: "post", topic: "AI dan programmer" }, pm)).toEqual({
      ok: false,
      error: "Pembuatan konten di Naya hanya untuk Owner dan Admin.",
    });
    const employee = await member("6281500000003", "Employee");
    expect(await tools.prepareTool("send_naya_task", { title: "X", details: "" }, employee)).toEqual({
      ok: false,
      error: "Instruksi ke Naya hanya untuk Owner, Admin, dan PM.",
    });
  });

  test("an owner queues a post on the Konten page after YES", async () => {
    const owner = await member("6281500000004", "Owner");
    const prepared = await tools.prepareTool(
      "create_naya_content",
      { kind: "post", topic: "AI makin canggih, kenapa programmer masih dibutuhkan?", notes: "Slide 1: hook. Slide 5: CTA", brand: "#digdaya" },
      owner,
    );
    if (!prepared?.ok) throw new Error(`not prepared: ${JSON.stringify(prepared)}`);
    expect(prepared.summary).toContain("Post sosmed (gambar)");
    expect((await tools.prepareTool("create_naya_content", { kind: "podcast", topic: "AI" }, owner))?.ok).toBe(false);

    const result = await tools.executeTool("create_naya_content", prepared.args, owner);
    expect(result.ok).toBe(true);
    expect(result.data).toContain(encodeURIComponent("/content"));
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select().from(schema.nayaVideos).where(eq(schema.nayaVideos.workspaceId, workspaceId));
    expect(row).toMatchObject({ kind: "post", status: "queued", durationSec: 0, voiceover: false, notes: "Slide 1: hook. Slide 5: CTA", createdBy: owner.actorId });
    expect(row.brandId).not.toBeNull();
  });
});
