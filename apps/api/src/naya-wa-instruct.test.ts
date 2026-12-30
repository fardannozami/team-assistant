/**
 * Instructions over WhatsApp (TUGAS): talked through with Naya first (the host daemon's side is
 * played here through the API), or sent straight away with TUGAS LANGSUNG; and the notices back to
 * whoever gave an instruction. Against a fake hermes-bridge and a fake WhatsApp socket. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-wa-instruct.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
// The fake socket takes messages as fast as they come; no pacing between them.
process.env.WHATSAPP_SEND_GAP_MS = "0";

describe.skipIf(!url)("instructions over WhatsApp", () => {
  let db: any;
  let app: typeof import("./index.js").app;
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
    app = (await import("./index.js")).app;
    for (const name of ["Owner", "Admin", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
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

  test("a PM instructs Naya with TUGAS LANGSUNG, in the default brand; an employee may not", async () => {
    const { tugasReply } = await import("./modules/naya/wa-instruct.js");
    await db.insert(schema.nayaBrands).values([{ workspaceId, name: "Digdaya", bible: { name: "Digdaya" }, isDefault: true }, { workspaceId, name: "Klien Retail", bible: { name: "Klien Retail" } }]);

    const employee = await member("6281400000001", "developer");
    expect(await tugasReply(employee, "TUGAS LANGSUNG Buat desain")).toBe("Instruksi ke Naya hanya untuk Owner, Admin, dan PM.");
    expect(instructed).toHaveLength(0);

    const pm = await member("6281400000002", "pm_sales");
    expect(await tugasReply(pm, "TUGAS")).toContain("Brand: Digdaya (default), Klien Retail");
    expect(await tugasReply(pm, "TUGAS LANGSUNG Riset\n#Tidak Ada")).toContain('Brand "Tidak Ada" tidak ditemukan');

    const reply = (await tugasReply(pm, "TUGAS LANGSUNG Buat 3 desain feed promo\nWarna cerah"))!;
    expect(reply).toContain("Instruksi diterima");
    expect(reply).toContain("Brand: Digdaya");
    expect(reply).toContain("https://naya.test/#login=ta_login_");
    expect(reply).toContain(encodeURIComponent("/my-tasks/default/t_wa1"));
    expect(instructed[0]).toMatchObject({ title: "Buat 3 desain feed promo" });
    expect(String(instructed[0]!.body)).toMatch(/^Warna cerah\n\nBrand: Digdaya \[brand:[0-9a-f-]{36}\]$/);

    const { eq } = await import("drizzle-orm");
    const [account] = await db.select({ userId: schema.employees.userId }).from(schema.employees).where(eq(schema.employees.id, pm.id));
    expect(await card("t_wa1")).toMatchObject({ createdBy: account.userId, picPool: "review", creatorNotice: null });

    await tugasReply(pm, "TUGAS LANGSUNG Riset kompetitor\n#klien-retail");
    expect(String(instructed[1]!.body)).toContain("Brand: Klien Retail [brand:");
    await tugasReply(pm, "tugas langsung: Catatan internal\n#tanpa");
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

  test("claude-worker's alert reaches active Owners and Admins only", async () => {
    const { eq } = await import("drizzle-orm");
    const roles = await db.select().from(schema.roles);
    const roleId = (name: string) => roles.find((role: { name: string }) => role.name === name)!.id;
    const ids: string[] = [];
    for (const [phone, role, isActive] of [["6281400000091", "Owner", true], ["6281400000092", "Admin", true], ["6281400000093", "Admin", false], ["6281400000094", "Employee", true]] as const) {
      const row = await member(phone, null);
      ids.push(row.id);
      await db.update(schema.employees).set({ roleId: roleId(role), isActive }).where(eq(schema.employees.id, row.id));
    }
    const alert = (body: unknown, token = process.env.INTERNAL_API_TOKEN ?? "dev-internal-token") =>
      app.request("/naya/worker-alert", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-internal-token": token, "x-workspace-id": workspaceId } });
    const before = sent.length;

    expect((await alert({ kind: "auth", message: "x" }, "wrong")).status).toBe(401);
    expect((await alert({ kind: "other", message: "x" })).status).toBe(400);
    expect(sent).toHaveLength(before);

    const response = await alert({ kind: "limit", message: "You've hit your weekly limit" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: 2 });
    expect(sent.slice(before).map((message) => message.jid).sort()).toEqual(["6281400000091@s.whatsapp.net", "6281400000092@s.whatsapp.net"]);
    expect(sent.at(-1)!.text).toContain("Pesan Claude: You've hit your weekly limit");
    for (const id of ids) await db.delete(schema.employees).where(eq(schema.employees.id, id));
  });

  describe("talked through with Naya first", () => {
    const daemon = (path: string, init: RequestInit = {}) =>
      app.request(`/naya/discussions${path}`, { ...init, headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaceId } });
    const next = async () => (await (await daemon("/next")).json()).discussion;
    const answer = (id: string, body: unknown) => daemon(`/${id}/answer`, { method: "POST", body: JSON.stringify(body) });
    const discussion = async (id: string) => {
      const { eq } = await import("drizzle-orm");
      return (await db.select().from(schema.nayaDiscussions).where(eq(schema.nayaDiscussions.id, id)))[0];
    };
    let pm: any;

    test("TUGAS opens a discussion; Naya's answer carries the draft brief; KIRIM waits for the latest", async () => {
      const { eq } = await import("drizzle-orm");
      const { tugasReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      [pm] = await db.select().from(schema.employees).where(eq(schema.employees.phone, "6281400000002"));
      const before = instructed.length;

      expect(await tugasReply(pm, "TUGAS Buat 3 desain feed promo\n#Klien Retail")).toContain("Naya sedang membaca tugas Anda (brand Klien Retail)");
      expect(instructed).toHaveLength(before);
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("masih menyusun draft brief");

      const turn = await next();
      expect(turn).toMatchObject({ turn: 1 });
      expect(turn.system).toContain("<brand_bible>");
      expect(turn.system).toContain("PANDUAN BRAND: Klien Retail");
      expect(turn.prompt).toContain("[Orang] Buat 3 desain feed promo");
      expect(turn.schema.required).toEqual(["reply", "brief", "ready"]);
      expect(await next()).toBeNull();

      // The person writes again while Naya is still thinking.
      expect(await discussionMessageReply(pm, "Diskon 30%, ukuran 4:5")).toBe("");
      expect((await answer(turn.id, { turn: 1, reply: "Promonya apa, dan ukurannya?", brief: { title: "3 feed promo", body: "Draf pertama" }, ready: false })).status).toBe(200);
      expect(sent.at(-1)!.text).toContain("── Draft brief ──");
      expect(sent.at(-1)!.text).toContain("*3 feed promo*");
      expect(sent.at(-1)!.text).toContain("Brand: Klien Retail");
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("masih memperbarui brief");

      const second = await next();
      expect(second).toMatchObject({ id: turn.id, turn: 2 });
      expect(second.prompt).toContain("[Naya] Promonya apa, dan ukurannya?");
      expect(second.prompt).toContain("[Orang] Diskon 30%, ukuran 4:5");
      expect(second.prompt).toContain('"title":"3 feed promo"');
      // A late answer to a turn already given out again is ignored.
      expect(await (await answer(turn.id, { turn: 1, reply: "x", brief: { title: "x", body: "x" } })).json()).toMatchObject({ ok: false });
      await answer(turn.id, { turn: 2, reply: "Siap, briefnya lengkap. Balas KIRIM.", brief: { title: "3 desain feed promo akhir tahun", body: "Diskon 30%, ukuran 4:5." }, ready: true });

      const sentReply = (await discussionMessageReply(pm, "kirim"))!;
      expect(sentReply).toContain("Instruksi diterima");
      expect(sentReply).toContain(encodeURIComponent(`/my-tasks/default/t_wa${instructed.length}`));
      expect(instructed.at(-1)).toMatchObject({ title: "3 desain feed promo akhir tahun" });
      expect(String(instructed.at(-1)!.body)).toMatch(/^Diskon 30%, ukuran 4:5\.\n\nBrand: Klien Retail \[brand:/);
      expect(await discussion(turn.id)).toMatchObject({ status: "sent", taskId: `t_wa${instructed.length}` });
      // Closed: messages go back to the usual handlers.
      expect(await discussionMessageReply(pm, "halo")).toBeNull();
    });

    test("commands keep working, BATAL drops it, and a standup or 30 idle minutes close it until LANJUT", async () => {
      const { eq } = await import("drizzle-orm");
      const { tugasReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      await tugasReply(pm, "TUGAS Riset harga kompetitor");
      expect(await discussionMessageReply(pm, "STANDUP")).toBeNull();
      expect(await discussionMessageReply(pm, "BATAL")).toContain("dibatalkan");
      expect(await discussionMessageReply(pm, "LANJUT")).toContain("Tidak ada diskusi");

      await tugasReply(pm, "TUGAS Riset harga kompetitor");
      const turn = await next();
      await answer(turn.id, { turn: 1, reply: "Kompetitor mana saja?", brief: { title: "Riset harga", body: "Bandingkan harga." }, ready: false });
      // A standup prompt after the last message takes over.
      const [session] = await db.insert(schema.standupSessions).values({ workspaceId, employeeId: pm.id, date: "2026-12-07" }).returning();
      expect(await discussionMessageReply(pm, "jawaban standup saya")).toBeNull();
      expect(await discussion(turn.id)).toMatchObject({ status: "closed", closedReason: "standup" });
      await db.update(schema.standupSessions).set({ status: "completed" }).where(eq(schema.standupSessions.id, session.id));

      const resumed = (await discussionMessageReply(pm, "LANJUT"))!;
      expect(resumed).toContain("Diskusi dilanjutkan");
      expect(resumed).toContain("*Riset harga*");
      expect((await discussion(turn.id)).status).toBe("open");

      await db.update(schema.nayaDiscussions).set({ lastActivityAt: new Date(Date.now() - 31 * 60_000) }).where(eq(schema.nayaDiscussions.id, turn.id));
      expect(await discussionMessageReply(pm, "Tokopedia dan Shopee")).toBeNull();
      expect(await discussion(turn.id)).toMatchObject({ status: "closed", closedReason: "idle" });
    });

    test("a failed answer tells the person; only the worker may take turns", async () => {
      const { tugasReply } = await import("./modules/naya/wa-instruct.js");
      await tugasReply(pm, "TUGAS Draf email follow-up");
      const turn = await next();
      await answer(turn.id, { turn: 1, error: "claude exited 1" });
      expect(sent.at(-1)!.text).toContain("Naya gagal membalas");
      expect(await next()).toBeNull();
      const { sign } = await import("hono/jwt");
      const { eq } = await import("drizzle-orm");
      const [{ userId }] = await db.select({ userId: schema.employees.userId }).from(schema.employees).where(eq(schema.employees.id, pm.id));
      const token = await sign({ sub: userId, role: "PM", workspaceId }, process.env.JWT_SECRET ?? "dev-secret-change-me");
      expect((await app.request("/naya/discussions/next", { headers: { authorization: `Bearer ${token}` } })).status).toBe(403);
    });
  });

  describe("DISKUSI: a chat with Naya for everyone", () => {
    const daemon = (path: string, init: RequestInit = {}) =>
      app.request(`/naya/discussions${path}`, { ...init, headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaceId } });
    const next = async () => (await (await daemon("/next")).json()).discussion;
    const answer = (id: string, body: unknown) => daemon(`/${id}/answer`, { method: "POST", body: JSON.stringify(body) });

    test("any member chats until STOP; KIRIM is for those who may instruct", async () => {
      const { eq } = await import("drizzle-orm");
      const { diskusiReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      const [dev] = await db.select().from(schema.employees).where(eq(schema.employees.phone, "6281400000001"));
      expect(await diskusiReply(dev, "DISKUSI")).toContain("mau diskusi apa?");
      expect(await next()).toBeNull();
      expect(await discussionMessageReply(dev, "Bagaimana cara menulis commit message yang baik?")).toBe("");

      const turn = await next();
      expect(turn).toMatchObject({ kind: "diskusi", turn: 1 });
      expect(turn.schema.required).toEqual(["reply"]);
      expect(turn.system).toContain("asisten AI tim");
      expect(turn.prompt).not.toContain("current_brief");
      await answer(turn.id, { turn: 1, reply: "Pakai kalimat perintah, singkat, jelaskan kenapa." });
      expect(sent.at(-1)).toEqual({ jid: "6281400000001@s.whatsapp.net", text: "Pakai kalimat perintah, singkat, jelaskan kenapa." });

      expect(await discussionMessageReply(dev, "KIRIM")).toContain("Hanya Owner, Admin, dan PM");
      expect(await discussionMessageReply(dev, "stop")).toContain("Diskusi selesai");
      expect(await discussionMessageReply(dev, "halo")).toBeNull();
    });

    test("a member made PM & Sales mid-chat is offered KIRIM and may use it", async () => {
      const { eq } = await import("drizzle-orm");
      const { diskusiReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      const [member] = await db.insert(schema.employees).values({ workspaceId, name: "Rina Sales", phone: "6281400000003", lead: null }).returning();
      const start = (await diskusiReply(member, "DISKUSI"))!;
      expect(start).not.toContain("KIRIM");
      expect(await discussionMessageReply(member, "Bantu ide caption promo")).toBe("");
      expect((await next()).system).not.toContain("Balas *KIRIM*");

      // The admin sets the position to PM & Sales; the next message raises the account.
      await db.update(schema.employees).set({ lead: "pm_sales" }).where(eq(schema.employees.id, member.id));
      const [fresh] = await db.select().from(schema.employees).where(eq(schema.employees.id, member.id));
      const pending = await db.select().from(schema.nayaDiscussions).where(eq(schema.nayaDiscussions.employeeId, member.id));
      await answer(pending[0].id, { turn: 1, reply: "Ini idenya." });
      expect(await discussionMessageReply(fresh, "Yang kedua bagus, kembangkan")).toBe("");
      expect((await next()).system).toContain("Balas *KIRIM*");
      expect((await diskusiReply(fresh, "DISKUSI"))!).toContain("Balas KIRIM kapan saja");
    });

    test("a PM turns a DISKUSI into a TUGAS with KIRIM", async () => {
      const { eq } = await import("drizzle-orm");
      const { diskusiReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      const [pm] = await db.select().from(schema.employees).where(eq(schema.employees.phone, "6281400000002"));
      expect(await diskusiReply(pm, "DISKUSI ide konten Ramadan untuk klien retail")).toContain("Naya sedang memikirkan");
      const chat = await next();
      expect(chat.kind).toBe("diskusi");
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("masih membalas");
      await answer(chat.id, { turn: 1, reply: "Tiga ide: ..." });

      expect(await discussionMessageReply(pm, "KIRIM")).toContain("menyusun draft brief");
      const brief = await next();
      expect(brief).toMatchObject({ id: chat.id, kind: "tugas", turn: 2 });
      expect(brief.system).toContain("PANDUAN BRAND: Digdaya");
      expect(brief.prompt).toContain("[Naya] Tiga ide: ...");
      expect(brief.prompt).toContain("Jadikan diskusi ini tugas");
      await answer(chat.id, { turn: 2, reply: "Ini briefnya.", brief: { title: "Konten Ramadan", body: "Tiga ide konten." }, ready: true });
      expect(sent.at(-1)!.text).toContain("*Konten Ramadan*");

      const before = instructed.length;
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("Instruksi diterima");
      expect(instructed).toHaveLength(before + 1);
      const [row] = await db.select().from(schema.nayaDiscussions).where(eq(schema.nayaDiscussions.id, chat.id));
      expect(row).toMatchObject({ kind: "tugas", status: "sent" });
    });
  });

  describe("CEK LAKU: an idea for the marketing council", () => {
    const daemon = (path: string, body?: unknown) =>
      app.request(`/naya${path}`, { method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaceId } });
    const next = async () => (await (await daemon("/discussions/next")).json()).discussion;
    const person = async (phone: string) => {
      const { eq } = await import("drizzle-orm");
      return (await db.select().from(schema.employees).where(eq(schema.employees.phone, phone)))[0];
    };
    /** The notice goes out after the daemon's request is answered. */
    const notice = async (before: number) => {
      for (let i = 0; i < 100 && sent.length === before; i++) await Bun.sleep(20);
      return sent.slice(before);
    };
    const outcome = { status: "done", score: 58, criteria: [], summary: "Uji dulu ke 10 kantor.", advisors: ["April Dunford"], report: "## Sidang" };

    test("the keyword, and who may use it", async () => {
      const { cekLakuReply, isCekLakuKeyword } = await import("./modules/naya/wa-instruct.js");
      expect(["CEK LAKU", "cek laku: kopi", "Ceklaku kopi", "cek-laku kopi"].map(isCekLakuKeyword)).toEqual([true, true, true, true]);
      expect(["cek lakukan ini", "tolong cek laku", "cek"].map(isCekLakuKeyword)).toEqual([false, false, false]);
      expect(await cekLakuReply(await person("6281400000001"), "CEK LAKU kopi literan")).toBe("Cek Laku hanya untuk Owner, Admin, dan PM.");
    });

    test("a photo and a target market become one check, and its sender hears the outcome", async () => {
      const { eq } = await import("drizzle-orm");
      const { cekLakuReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      const pm = await person("6281400000002");
      const jid = "6281400000002@s.whatsapp.net";
      expect(await cekLakuReply(pm, "CEK LAKU", ["b4b4b4b4-0000-4000-8000-000000000001.jpg"])).toContain("Naya sedang membaca ide Anda");
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("masih membaca");

      const turn = await next();
      expect(turn).toMatchObject({ kind: "ceklaku", turn: 1 });
      expect(turn.schema.properties.brief.required).toEqual(["idea", "target"]);
      expect(turn.system).toContain("jangan memberi skor");
      expect(turn.prompt).toContain("(mengirim gambar) (lampiran: Gambar 1)");
      await daemon(`/discussions/${turn.id}/answer`, { turn: 1, reply: "Siapa target marketnya?", brief: { idea: "Kopi literan langganan, Rp90.000 per liter", target: "" }, ready: false });
      expect(sent.at(-1)!.text).toContain("*Target market:* (belum ada)");
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("Isi target market.");

      // A line starting with # is part of the idea, not a brand.
      expect(await discussionMessageReply(pm, "Kantor kecil di Surabaya\n#kopiliteran")).toBe("");
      const second = await next();
      expect(second.prompt).toContain("#kopiliteran");
      expect(second.prompt).toContain("Rp90.000");
      await daemon(`/discussions/${second.id}/answer`, { turn: 2, reply: "Siap, balas KIRIM.", brief: { idea: "Kopi literan langganan, Rp90.000 per liter", target: "Kantor kecil di Surabaya" }, ready: true });
      expect(sent.at(-1)!.text).toContain("*Target market:* Kantor kecil di Surabaya");

      // KIRIM twice at once makes one check.
      const replies = await Promise.all([discussionMessageReply(pm, "KIRIM"), discussionMessageReply(pm, "KIRIM")]);
      expect(replies.filter((reply) => reply?.includes("masuk antrean"))).toHaveLength(1);
      const checks = await db.select().from(schema.nayaIdeaChecks).where(eq(schema.nayaIdeaChecks.workspaceId, workspaceId));
      expect(checks).toHaveLength(1);
      expect(checks[0]).toMatchObject({ idea: "Kopi literan langganan, Rp90.000 per liter", target: "Kantor kecil di Surabaya", status: "queued" });
      expect(checks[0].createdBy).not.toBeNull();

      const id = checks[0].id;
      expect((await (await daemon("/ideas/next")).json()).check.id).toBe(id);
      const before = sent.length;
      expect((await daemon(`/ideas/${id}/answer`, outcome)).status).toBe(200);
      const [message, ...more] = await notice(before);
      expect(more).toEqual([]);
      expect(message!.jid).toBe(jid);
      expect(message!.text).toContain("*Perlu validasi* · skor 58/100");
      expect(message!.text).toContain("Uji dulu ke 10 kantor.");
      expect(message!.text).toContain(encodeURIComponent(`/ideas/${id}`));
    });

    test("a failed check is told too; one from the web page is not; BATAL sends nothing", async () => {
      const { createIdeaCheck } = await import("./modules/naya/ideas.js");
      const { cekLakuReply, discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
      const pm = await person("6281400000002");
      expect(await cekLakuReply(pm, "CEK LAKU")).toContain("Ide apa yang mau dicek?");
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("Belum ada ide");
      expect(await discussionMessageReply(pm, "Katering diet untuk karyawan kantor")).toBe("");
      const turn = await next();
      await daemon(`/discussions/${turn.id}/answer`, { turn: 1, reply: "Siap.", brief: { idea: "Katering diet kantor", target: "Karyawan kantor" }, ready: true });
      expect(await discussionMessageReply(pm, "KIRIM")).toContain("masuk antrean");
      const { id } = (await (await daemon("/ideas/next")).json()).check;
      let before = sent.length;
      await daemon(`/ideas/${id}/answer`, { status: "failed", error: "Waktu habis." });
      expect((await notice(before))[0]!.text).toContain("Cek Laku gagal");

      const web = await createIdeaCheck(workspaceId, null, { idea: "Ide dari halaman web", target: "Kantor" });
      await daemon("/ideas/next");
      before = sent.length;
      await daemon(`/ideas/${web}/answer`, outcome);
      await Bun.sleep(200);
      expect(sent).toHaveLength(before);

      await cekLakuReply(pm, "CEK LAKU sewa kursi kantor");
      expect(await discussionMessageReply(pm, "BATAL")).toContain("Cek Laku dibatalkan");
      expect((await (await daemon("/ideas/next")).json()).check).toBeNull();
    });

    test("a PDF or Word file sent on WhatsApp reaches Claude; files outside a Cek Laku are left alone", async () => {
      const { createCipheriv, hkdfSync, randomBytes } = await import("node:crypto");
      const { mkdtemp, rm } = await import("node:fs/promises");
      const { tmpdir } = await import("node:os");
      const { join } = await import("node:path");
      const { Document, Packer, Paragraph } = await import("docx");
      const { bots } = await import("./modules/whatsapp/bot/state.js");
      const { handleIncomingMessage } = await import("./modules/whatsapp/bot/inbound.js");
      const pm = await person("6281400000002");
      const jid = "6281400000002@s.whatsapp.net";
      const media = await mkdtemp(join(tmpdir(), "naya-media-"));
      const mediaDir = process.env.NAYA_MEDIA_DIR;
      process.env.NAYA_MEDIA_DIR = media;
      const state = { workspaceId, processedIds: new Set(), ...bots.get(workspaceId) } as any;
      const socket = { ...state.sock, sendPresenceUpdate: async () => undefined };
      const realFetch = globalThis.fetch;
      const downloads: string[] = [];
      const files = new Map<string, Buffer>();
      globalThis.fetch = (async (input: any, init: any) => {
        const url = String(input?.url ?? input);
        if (!url.includes("mmg.whatsapp.net")) return realFetch(input, init);
        downloads.push(url);
        return new Response(new Uint8Array(files.get(new URL(url).pathname)!));
      }) as typeof fetch;
      let n = 0;
      // The bot "types" for a few seconds before each reply, hence this test's longer timeout.
      /** Sends a file the way WhatsApp does: encrypted, fetched from its media host. */
      const send = async (bytes: Buffer, fileName: string, caption?: string, fileLength = bytes.length) => {
        const mediaKey = randomBytes(32);
        const keys = Buffer.from(hkdfSync("sha256", mediaKey, Buffer.alloc(32), "WhatsApp Document Keys", 112));
        const cipher = createCipheriv("aes-256-cbc", keys.subarray(16, 48), keys.subarray(0, 16));
        const path = `/file-${++n}`;
        files.set(path, Buffer.concat([cipher.update(bytes), cipher.final(), Buffer.alloc(10)]));
        const documentMessage = { url: `https://mmg.whatsapp.net${path}`, directPath: path, mediaKey, fileName, fileLength, mimetype: "application/octet-stream", caption };
        const before = sent.length;
        await handleIncomingMessage(state, socket as never, { key: { id: `doc-${n}`, remoteJid: jid, fromMe: false }, message: caption ? { documentWithCaptionMessage: { message: { documentMessage } } } : { documentMessage } } as never);
        return sent.slice(before).map((message) => message.text).join("\n");
      };
      const pdf = Buffer.from("%PDF-1.4 proposal kopi");
      try {
        // No Cek Laku open: ignored, and not even downloaded.
        expect(await send(pdf, "laporan.pdf")).toBe("");
        expect(await send(pdf, "laporan.pdf", "TUGAS rapikan")).toBe("");
        expect(downloads).toEqual([]);

        expect(await send(pdf, "proposal.pdf", "CEK LAKU")).toContain("Naya sedang membaca ide Anda");
        const first = await next();
        expect(first.prompt).toContain("[Orang] (mengirim dokumen) (lampiran: Dokumen 1: proposal.pdf)");
        expect(first.documents).toEqual([{ label: "Dokumen 1", data: pdf.toString("base64") }]);
        await daemon(`/discussions/${first.id}/answer`, { turn: 1, reply: "Siapa targetnya?", brief: { idea: "Kopi literan", target: "" }, ready: false });

        // While it is open a file needs no caption; a Word file travels as text.
        const word = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Target: kantor kecil & UMKM"), new Paragraph("#kopi Rp90.000")] }] }));
        expect(await send(word, "target.docx")).toBe("");
        const second = await next();
        expect(second.prompt).toContain('<dokumen nama="target.docx">\nTarget: kantor kecil & UMKM\n#kopi Rp90.000\n</dokumen>');
        expect(second.documents).toHaveLength(1);

        // Claude could not take it: the PDF is not given again, and the person is told.
        await daemon(`/discussions/${second.id}/answer`, { turn: 2, error: "prompt is too long" });
        expect(sent.at(-1)!.text).toContain("Kirim dokumennya sekali lagi");
        const { discussionMessageReply } = await import("./modules/naya/wa-instruct.js");
        expect(await discussionMessageReply(pm, "Targetnya kantor kecil")).toBe("");
        const third = await next();
        expect(third.documents).toEqual([]);
        expect(third.prompt).toContain("(dokumen proposal.pdf gagal dibaca)");
        expect(third.prompt).toContain("Rp90.000");

        expect(await send(Buffer.from("PK bukan word"), "deck.pptx")).toContain("hanya bisa membaca PDF dan Word");
        const count = downloads.length;
        expect(await send(pdf, "besar.pdf", undefined, 9 * 1024 * 1024)).toContain("terlalu besar");
        expect(downloads).toHaveLength(count);
        await discussionMessageReply(pm, "BATAL");
      } finally {
        globalThis.fetch = realFetch;
        if (mediaDir === undefined) delete process.env.NAYA_MEDIA_DIR;
        else process.env.NAYA_MEDIA_DIR = mediaDir;
        await rm(media, { recursive: true, force: true });
      }
    }, 30_000);

    test("only the newest PDFs are shown, under numbers that stay the same", async () => {
      const { conversationPdfs, turnPrompt } = await import("./modules/naya/discussions.js");
      const messages = [1, 2, 3].map((i) => ({ role: "user" as const, text: `pesan ${i}`, at: "", documents: [{ id: `${i}.pdf`, name: `${i}.pdf` }] }));
      expect(conversationPdfs(messages).map((pdf) => pdf.shown)).toEqual([false, true, true]);
      const prompt = turnPrompt(messages, null, "ceklaku");
      expect(prompt).toContain("pesan 1 (lampiran: Dokumen 1: 1.pdf, tidak ditampilkan lagi)");
      expect(prompt).toContain("pesan 3 (lampiran: Dokumen 3: 3.pdf)");
    });
  });
});
