/**
 * Instructions over WhatsApp (TUGAS) and the notices back to whoever gave an instruction, against a
 * fake hermes-bridge and a fake WhatsApp socket. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-wa-instruct.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("instructions over WhatsApp", () => {
  let db: any;
  let schema: typeof import("@repo/database");
  let server: ReturnType<typeof Bun.serve>;
  let workspaceId: string;
  /** The fake Hermes board, and what the bridge was asked to create. */
  const board: { id: string; title: string; status: string; board: string }[] = [];
  const instructed: Record<string, unknown>[] = [];
  /** Messages the fake WhatsApp socket sent, by number. */
  const sent: { jid: string; text: string }[] = [];
  const env = { ...process.env };

  beforeAll(async () => {
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (request.method === "POST" && path === "/tasks") {
          const body = (await request.json()) as Record<string, unknown>;
          instructed.push(body);
          const id = `t_wa${instructed.length}`;
          board.push({ id, title: String(body.title), status: "triage", board: "default" });
          return Response.json({ id, board: "default" });
        }
        if (path === "/tasks") return Response.json({ tasks: { availability: "available", data: board }, boards: [{ slug: "default", current: true }] });
        return Response.json({ error: "not faked" }, { status: 404 });
      },
    });
    Object.assign(process.env, { HERMES_BRIDGE_URL: `http://127.0.0.1:${server.port}`, BRIDGE_TOKEN: "test", NAYA_WEB_URL: "https://naya.test" });
    delete process.env.OPERATOR_WORKSPACE_ID;

    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    for (const name of ["Owner", "Admin", "Manager", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    workspaceId = (await schema.createWorkspace(db, { name: "TUGAS test" })).id;
    const { bots } = await import("./modules/whatsapp/bot/state.js");
    bots.set(workspaceId, { workspaceId, sock: { sendMessage: async (jid: string, message: { text: string }) => { sent.push({ jid, text: message.text }); } } } as never);
  });

  afterAll(async () => {
    server?.stop(true);
    const { bots } = await import("./modules/whatsapp/bot/state.js");
    bots.delete(workspaceId);
    const { eq } = await import("drizzle-orm");
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    process.env = env;
  });

  const member = async (phone: string, lead: string | null) => {
    const [row] = await db.insert(schema.employees).values({ workspaceId, name: `Member ${phone}`, phone, lead }).returning();
    return row;
  };
  const card = async (taskId: string) => {
    const { and, eq } = await import("drizzle-orm");
    return (await db.select().from(schema.nayaCards).where(and(eq(schema.nayaCards.workspaceId, workspaceId), eq(schema.nayaCards.taskId, taskId))))[0];
  };
  const setStatus = (id: string, status: string) => { board.find((task) => task.id === id)!.status = status; };

  test("a PM instructs Naya with TUGAS, in the default brand; an employee may not", async () => {
    const { tugasReply } = await import("./modules/naya/wa-instruct.js");
    await db.insert(schema.nayaBrands).values([{ workspaceId, name: "Digdaya", bible: { name: "Digdaya" }, isDefault: true }, { workspaceId, name: "Klien Retail", bible: { name: "Klien Retail" } }]);

    const employee = await member("6281400000001", "developer");
    expect(await tugasReply(employee, "TUGAS Buat desain")).toBe("Instruksi ke Naya hanya untuk Owner, Admin, dan PM.");
    expect(instructed).toHaveLength(0);

    const pm = await member("6281400000002", "pm_sales");
    expect(await tugasReply(pm, "TUGAS")).toContain("Brand: Digdaya (default), Klien Retail");
    expect(await tugasReply(pm, "TUGAS Riset\n#Tidak Ada")).toContain('Brand "Tidak Ada" tidak ditemukan');

    const reply = (await tugasReply(pm, "TUGAS Buat 3 desain feed promo\nWarna cerah"))!;
    expect(reply).toContain("Instruksi diterima");
    expect(reply).toContain("Brand: Digdaya");
    expect(reply).toContain("https://naya.test/#login=ta_login_");
    expect(reply).toContain(encodeURIComponent("/my-tasks/default/t_wa1"));
    expect(instructed[0]).toMatchObject({ title: "Buat 3 desain feed promo" });
    expect(String(instructed[0]!.body)).toMatch(/^Warna cerah\n\nBrand: Digdaya \[brand:[0-9a-f-]{36}\]$/);

    const { eq } = await import("drizzle-orm");
    const [account] = await db.select({ userId: schema.employees.userId }).from(schema.employees).where(eq(schema.employees.id, pm.id));
    expect(await card("t_wa1")).toMatchObject({ createdBy: account.userId, picPool: "review", creatorNotice: null });

    await tugasReply(pm, "TUGAS Riset kompetitor\n#klien-retail");
    expect(String(instructed[1]!.body)).toContain("Brand: Klien Retail [brand:");
    await tugasReply(pm, "TUGAS Catatan internal\n#tanpa");
    expect(instructed[2]!.body).toBeUndefined();
  });

  test("the instructor hears when the AI is done and when it is approved, and again after a revision", async () => {
    const { notifyCreators } = await import("./modules/naya/notify.js");
    const pmJid = "6281400000002@s.whatsapp.net";
    const mine = () => sent.filter((message) => message.jid === pmJid);

    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 0 });
    setStatus("t_wa1", "review");
    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 1 });
    expect(mine().at(-1)!.text).toContain('"Buat 3 desain feed promo" selesai dikerjakan AI');
    expect(mine().at(-1)!.text).toContain("https://naya.test/#login=");
    expect((await card("t_wa1")).creatorNotice).toBe("review");
    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 0 });

    // Sent back for changes, then handed over again: told again.
    setStatus("t_wa1", "running");
    await notifyCreators(workspaceId);
    expect((await card("t_wa1")).creatorNotice).toBeNull();
    setStatus("t_wa1", "review");
    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 1 });

    setStatus("t_wa1", "done");
    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 1 });
    expect(mine().at(-1)!.text).toContain("sudah disetujui");
    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 0 });
  });

  test("cards from before the notices, and instructors without WhatsApp, get nothing", async () => {
    const { eq } = await import("drizzle-orm");
    const { notifyCreators } = await import("./modules/naya/notify.js");
    await db.update(schema.nayaCards).set({ creatorNotice: "off" }).where(eq(schema.nayaCards.taskId, "t_wa2"));
    setStatus("t_wa2", "review");
    const [owner] = await db.insert(schema.users).values({ workspaceId, email: `tugas-owner-${workspaceId}@test.local`, name: "Owner" }).returning();
    await db.insert(schema.nayaCards).values({ workspaceId, board: "default", taskId: "t_dash", createdBy: owner.id });
    board.push({ id: "t_dash", title: "Dari dashboard", status: "review", board: "default" });
    expect(await notifyCreators(workspaceId)).toEqual({ creatorNotices: 0 });
    expect((await card("t_wa2")).creatorNotice).toBe("off");
    expect((await card("t_dash")).creatorNotice).toBe("review");
  });
});
