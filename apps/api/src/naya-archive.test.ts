/**
 * Arsip on the Kanban end to end: who may archive, restore and delete, what daily keeps of an
 * archived card (when, by whom, from which status), what leaves the board with it, and what a
 * deleted card (archived, or done straight from Selesai) leaves behind. Against a fake hermes-bridge.
 * Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-archive.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const RUNNING = "Tunggu proses agent selesai sebelum mengarsipkan kartu ini.";
/** The bridge's refusal for a done card another card still waits on (kanban-write.ts stillUsedText). */
const STILL_USED = 'Kartu tidak bisa dihapus karena masih dipakai oleh kartu aktif "Lanjutan riset" (#t_after, Siap). Selesaikan atau arsipkan kartu tersebut terlebih dulu.';

describe.skipIf(!url)("naya archive", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  let server: ReturnType<typeof Bun.serve>;
  let workspaceId: string;
  const env = { ...process.env };
  const tokens: Record<string, string> = {};
  const users: Record<string, string> = {};
  let employeeId: string;

  /** The fake Hermes board: a split card waits on its parts (here only t_root on t_part). */
  type Card = { id: string; title: string; status: string; assignee?: string; archivedAt?: string };
  const cards = new Map<string, Card>();
  const parts: Record<string, string[]> = { t_root: ["t_part"] };
  /** Hermes' children: the cards that wait on a card (a continuation, the split card of a subtask). */
  const uses: Record<string, string[]> = { t_fin: ["t_split"], t_used: ["t_after"] };
  const writes: { method: string; path: string; body?: any }[] = [];
  const put = (...list: Card[]) => list.forEach((card) => cards.set(card.id, { ...card }));
  const error = (status: number, message: string) => Response.json({ error: message }, { status });

  const req = (who: string, path: string, init: RequestInit = {}) =>
    app.request(`/naya${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${tokens[who]}`, ...init.headers } });
  const post = (who: string, path: string, body: unknown = {}) => req(who, path, { method: "POST", body: JSON.stringify(body) });

  beforeAll(async () => {
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const { pathname } = new URL(request.url);
        const body = request.method === "GET" ? undefined : await request.json().catch(() => undefined);
        if (request.method !== "GET") writes.push({ method: request.method, path: pathname, body });
        const all = [...cards.values()];
        if (request.method === "GET" && pathname === "/tasks") {
          return Response.json({
            tasks: { availability: "available", data: all.filter((card) => card.status !== "archived").map(({ archivedAt: _, ...card }) => card) },
            boards: [{ slug: "default", current: true, archived: all.filter((card) => card.status === "archived").length }],
          });
        }
        if (request.method === "GET" && pathname === "/tasks/archived") {
          return Response.json({ tasks: { availability: "available", data: all.filter((card) => card.status === "archived") } });
        }
        const match = pathname.match(/^\/tasks\/([^/]+)(?:\/(archive|unarchive))?$/);
        const card = match ? cards.get(match[1]!) : undefined;
        if (match?.[2] === "archive" && request.method === "POST") {
          if (!card) return error(404, "Task tidak dikenal.");
          if (card.status === "archived") return error(409, "Kartu ini sudah diarsipkan.");
          if (card.status === "running") return error(409, RUNNING);
          const along = body.cascade ? (parts[card.id] ?? []).map((id) => cards.get(id)!).filter((part) => part && part.status !== "done" && part.status !== "archived") : [];
          const archived = [card, ...along].map((item) => ({ id: item.id, from: item.status }));
          const at = new Date().toISOString();
          for (const item of [card, ...along]) Object.assign(item, { status: "archived", archivedAt: at });
          return Response.json({ ok: true, archivedIds: archived.map((item) => item.id), archived, title: card.title, assignee: card.assignee ?? null, status: archived[0]!.from });
        }
        if (match?.[2] === "unarchive" && request.method === "POST") {
          if (!card) return error(404, "Kartu sudah tidak ada.");
          if (card.status !== "archived") return error(409, "Kartu ini tidak sedang diarsipkan.");
          const along = (parts[card.id] ?? []).filter((id) => cards.get(id)?.status === "archived" && id in body.from).map((id) => cards.get(id)!);
          const restored = [card, ...along].map((item) => ({ id: item.id, status: body.from[item.id] === "running" ? "ready" : (body.from[item.id] ?? "todo") }));
          for (const item of restored) Object.assign(cards.get(item.id)!, { status: item.status, archivedAt: undefined });
          return Response.json({ ok: true, restoredIds: restored.map((item) => item.id), restored });
        }
        if (match && !match[2] && request.method === "DELETE") {
          if (!card) return error(404, "Kartu sudah tidak ada.");
          if (card.status !== "archived" && card.status !== "done") return error(409, "Arsipkan kartu ini dulu sebelum menghapusnya.");
          const busy = (uses[card.id] ?? []).map((id) => cards.get(id)).filter((other) => other && other.status !== "done" && other.status !== "archived");
          if (busy.length) return error(409, STILL_USED);
          cards.delete(card.id);
          return Response.json({ ok: true, title: card.title, attachments: 2, previousStatus: card.status });
        }
        return error(404, "not faked");
      },
    });
    Object.assign(process.env, { HERMES_BRIDGE_URL: `http://127.0.0.1:${server.port}`, BRIDGE_TOKEN: "test" });
    delete process.env.OPERATOR_WORKSPACE_ID;

    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
  });

  // The people and the cards, apart from loading the app, so neither hook runs into the time limit.
  beforeAll(async () => {
    const { sign } = await import("hono/jwt");
    const { eq } = await import("drizzle-orm");
    for (const name of ["Owner", "Admin", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    workspaceId = (await schema.createWorkspace(db, { name: "Naya archive test" })).id;
    for (const [key, role] of [["owner", "Owner"], ["admin", "Admin"], ["pm", "PM"], ["employee", "Employee"]] as const) {
      const [roleRow] = await db.select().from(schema.roles).where(eq(schema.roles.name, role));
      const [user] = await db.insert(schema.users).values({ workspaceId, email: `archive-${key}-${workspaceId}@test.local`, name: `Si ${key}`, roleId: roleRow.id }).returning();
      users[key] = user.id;
      tokens[key] = await sign({ sub: user.id, role, workspaceId }, process.env.JWT_SECRET ?? "dev-secret-change-me");
    }
    const [employee] = await db.insert(schema.employees).values({ workspaceId, name: "Rina", phone: "6281500009001", userId: users.employee }).returning();
    employeeId = employee.id;

    put(
      { id: "t_root", title: "Kampanye Q1", status: "review", assignee: "naya" },
      { id: "t_part", title: "Visual kampanye", status: "ready", assignee: "naya-3a" },
      { id: "t_run", title: "Riset pasar", status: "running", assignee: "naya-2b" },
      { id: "t_live", title: "Laporan mingguan", status: "review", assignee: "naya" },
      { id: "t_done", title: "Selesai lama", status: "done" },
      { id: "t_orig", title: "Brief awal", status: "done" },
      { id: "t_cont", title: "Design requirement: Brief awal", status: "todo", assignee: "naya-3a" },
      { id: "t_mine", title: "Kartu Rina", status: "done" },
    );
    const card = (taskId: string, extra: Record<string, unknown> = {}) => ({ workspaceId, board: "default", taskId, ...extra });
    await db.insert(schema.nayaCards).values([
      card("t_root", { picEmployeeId: employeeId }),
      card("t_live", { picEmployeeId: employeeId }),
      card("t_mine", { picEmployeeId: employeeId }),
      card("t_orig", { continuedTo: "t_cont", continuedStep: "design" }),
      card("t_cont", { continuesFrom: "t_orig" }),
    ]);
    await db.insert(schema.nayaChecklistItems).values([
      card("t_root", { title: "Hasil kampanye", picEmployeeId: employeeId }),
      card("t_live", { title: "Hasil laporan", picEmployeeId: employeeId }),
      card("t_cont", { title: "Requirement", picEmployeeId: employeeId, status: "done" }),
    ]);
    await db.insert(schema.nayaTeamComments).values(card("t_cont", { authorId: users.owner, body: "Cek ulang warnanya" }));
    await db.insert(schema.nayaDiscussions).values({ workspaceId, employeeId, status: "sent", board: "default", taskId: "t_cont" });
  });

  afterAll(async () => {
    server?.stop(true);
    const { eq } = await import("drizzle-orm");
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    process.env = env;
  });

  const row = async (taskId: string) => {
    const { and, eq } = await import("drizzle-orm");
    const [found] = await db.select().from(schema.nayaCards).where(and(eq(schema.nayaCards.workspaceId, workspaceId), eq(schema.nayaCards.taskId, taskId)));
    return found;
  };
  const audits = async (action: string) => {
    const { and, eq } = await import("drizzle-orm");
    return db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.workspaceId, workspaceId), eq(schema.auditLogs.action, action)));
  };

  test("Owner, Admin and PM archive and restore; only Owner and Admin delete; an employee does neither", async () => {
    expect((await post("employee", "/tasks/t_live/archive")).status).toBe(403);
    expect((await post("employee", "/tasks/t_live/unarchive")).status).toBe(403);
    expect((await req("employee", "/tasks/t_live", { method: "DELETE" })).status).toBe(403);
    expect((await req("pm", "/tasks/t_done", { method: "DELETE" })).status).toBe(403);
    expect(writes).toHaveLength(0);
    expect((await req("pm", "/me")).status).toBe(200);
    expect((await (await req("pm", "/me")).json()).can).toMatchObject({ archive: true, delete: false });
  });

  test("a card an agent is working on stays on the board", async () => {
    const res = await post("owner", "/tasks/t_run/archive");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(RUNNING);
    expect(await row("t_run")).toBeUndefined();
  });

  test("archiving a split card takes its unfinished part along, and daily keeps when, who and from where", async () => {
    const res = await post("pm", "/tasks/t_root/archive", { note: "Klien menunda kampanye" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, archivedIds: ["t_root", "t_part"] });
    expect(writes.at(-1)).toMatchObject({ path: "/tasks/t_root/archive", body: { note: "Klien menunda kampanye", cascade: true, actor: { id: users.pm, name: "Si pm", role: "PM" } } });
    const [root, part] = [await row("t_root"), await row("t_part")];
    expect(root).toMatchObject({ archivedBy: users.pm, archivedFrom: "review", picEmployeeId: employeeId });
    expect(part).toMatchObject({ archivedBy: users.pm, archivedFrom: "ready" });
    expect(root.archivedAt).toBeInstanceOf(Date);
    expect(part.archivedAt.getTime()).toBe(root.archivedAt.getTime());
    const [logged] = await audits("naya.archive");
    expect(logged).toMatchObject({ actorId: users.pm, resource: "kanban_task", resourceId: "t_root", metadata: { title: "Kampanye Q1", assignee: "naya", from: "review", with: ["t_part"] } });
    expect((await post("pm", "/tasks/t_root/archive")).status).toBe(409);
  });

  test("a continuation card is archived alone", async () => {
    expect((await post("admin", "/tasks/t_cont/archive")).status).toBe(200);
    expect(writes.at(-1)).toMatchObject({ path: "/tasks/t_cont/archive", body: { cascade: false } });
    expect(await row("t_orig")).toMatchObject({ archivedAt: null, continuedTo: "t_cont" });
  });

  test("an archived card leaves its PIC's load and the board's summaries, but its checklist still reads", async () => {
    const people = await (await req("owner", "/people")).json();
    expect(people.find((person: { id: string }) => person.id === employeeId)).toMatchObject({ load: 1 });
    const summaries = (await (await req("owner", "/cards")).json()) as { taskId: string; total: number }[];
    expect(summaries.map((card) => card.taskId).sort()).toEqual(["t_live", "t_mine", "t_orig"]);
    const checklist = await req("owner", "/tasks/t_root/checklist");
    expect(checklist.status).toBe(200);
    expect(await checklist.json()).toMatchObject({ status: "archived", next: null, items: [{ title: "Hasil kampanye", status: "in_progress" }] });
    expect((await req("owner", "/tasks/t_live/checklist")).status).toBe(200);
    expect((await req("owner", "/tasks/t_nope/checklist")).status).toBe(404);
  });

  test("the Arsip column says who archived each card; an employee sees and counts only their own", async () => {
    expect((await post("owner", "/tasks/t_mine/archive")).status).toBe(200);
    const all = await (await req("owner", "/tasks/archived")).json();
    const byId = Object.fromEntries(all.tasks.data.map((card: { id: string }) => [card.id, card]));
    expect(Object.keys(byId).sort()).toEqual(["t_cont", "t_mine", "t_part", "t_root"]);
    expect(byId.t_root).toMatchObject({ title: "Kampanye Q1", archivedBy: "Si pm", archivedFrom: "review" });
    expect(byId.t_cont).toMatchObject({ archivedBy: "Si admin", archivedFrom: "todo" });
    expect(byId.t_mine).toMatchObject({ archivedBy: "Si owner", archivedFrom: "done" });
    expect((await (await req("owner", "/tasks")).json()).boards).toEqual([{ slug: "default", current: true, archived: 4 }]);

    // Their own: PIC of the card, or of one of its checklist items (t_cont); not the split card's part.
    const own = await (await req("employee", "/tasks/archived")).json();
    expect(own.tasks.data.map((card: { id: string }) => card.id).sort()).toEqual(["t_cont", "t_mine", "t_root"]);
    const board = await (await req("employee", "/tasks")).json();
    expect(board.boards).toEqual([{ slug: "default", current: true, archived: 3 }]);
    expect(board.tasks.data.map((card: { id: string }) => card.id)).toEqual(["t_live"]);
  });

  test("Pulihkan puts a card and the parts archived with it back where they were", async () => {
    const res = await post("pm", "/tasks/t_root/unarchive", { note: "Jalan lagi" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, restoredIds: ["t_root", "t_part"], restored: [{ id: "t_root", status: "review" }, { id: "t_part", status: "ready" }] });
    expect(writes.at(-1)).toMatchObject({ path: "/tasks/t_root/unarchive", body: { note: "Jalan lagi", from: { t_root: "review", t_part: "ready" } } });
    expect(await row("t_root")).toMatchObject({ archivedAt: null, archivedBy: null, archivedFrom: null, picEmployeeId: employeeId });
    expect(await row("t_part")).toMatchObject({ archivedAt: null, archivedFrom: null });
    expect(await audits("naya.unarchive")).toMatchObject([{ actorId: users.pm, resourceId: "t_root", metadata: { restored: [{ id: "t_root", status: "review" }, { id: "t_part", status: "ready" }] } }]);
    const again = await post("pm", "/tasks/t_root/unarchive");
    expect(again.status).toBe(409);
    expect((await (await req("owner", "/people")).json()).find((person: { id: string }) => person.id === employeeId)).toMatchObject({ load: 2 });
  });

  test("Hapus is for an archived card only, and takes what Naya kept of it", async () => {
    const live = await req("admin", "/tasks/t_live", { method: "DELETE" });
    expect(live.status).toBe(409);
    expect((await live.json()).error).toBe("Arsipkan kartu ini dulu sebelum menghapusnya.");
    expect(await row("t_live")).toBeDefined();

    expect((await req("owner", "/tasks/t_cont", { method: "DELETE" })).status).toBe(200);
    const { and, eq } = await import("drizzle-orm");
    const where = (table: any) => and(eq(table.workspaceId, workspaceId), eq(table.taskId, "t_cont"));
    expect(await row("t_cont")).toBeUndefined();
    expect(await db.select().from(schema.nayaChecklistItems).where(where(schema.nayaChecklistItems))).toEqual([]);
    expect(await db.select().from(schema.nayaTeamComments).where(where(schema.nayaTeamComments))).toEqual([]);
    const [discussion] = await db.select().from(schema.nayaDiscussions).where(eq(schema.nayaDiscussions.workspaceId, workspaceId));
    expect(discussion).toMatchObject({ status: "sent", board: "default", taskId: null });
    expect(await row("t_orig")).toMatchObject({ continuedTo: null, continuedStep: null });
    expect(await audits("naya.delete")).toMatchObject([{ actorId: users.owner, resourceId: "t_cont", metadata: { title: "Design requirement: Brief awal", attachments: 2, status: "archived" } }]);

    const again = await req("owner", "/tasks/t_cont", { method: "DELETE" });
    expect(again.status).toBe(404);
    expect((await again.json()).error).toBe("Kartu sudah tidak ada.");
    expect((await post("owner", "/tasks/t_cont/unarchive")).status).toBe(404);
  });

  test("a card Hermes already lost is cleaned up here, archived or done; an id it never had stays a plain 404", async () => {
    cards.delete("t_mine");
    const res = await req("admin", "/tasks/t_mine", { method: "DELETE" });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Kartu sudah tidak ada.");
    expect(await row("t_mine")).toBeUndefined();

    // A done card deleted in Hermes whose clean-up here failed half way: asking again finishes it.
    cards.delete("t_orig");
    const again = await req("admin", "/tasks/t_orig", { method: "DELETE" });
    expect(again.status).toBe(404);
    expect((await again.json()).error).toBe("Kartu sudah tidak ada.");
    expect(await row("t_orig")).toBeUndefined();

    const before = await db.select().from(schema.nayaCards).where((await import("drizzle-orm")).eq(schema.nayaCards.workspaceId, workspaceId));
    const never = await req("owner", "/tasks/t_never", { method: "DELETE" });
    expect(never.status).toBe(404);
    expect((await never.json()).error).toBe("Kartu sudah tidak ada.");
    expect(await row("t_never")).toBeUndefined();
    expect(await db.select().from(schema.nayaCards).where((await import("drizzle-orm")).eq(schema.nayaCards.workspaceId, workspaceId))).toHaveLength(before.length);
  });

  test("Hapus takes a done card straight from Selesai, and what Naya kept of it", async () => {
    const { and, eq } = await import("drizzle-orm");
    // t_fin continues t_src, and is a subtask of t_split (done, so nothing waits on it any more).
    put(
      { id: "t_src", title: "Riset sumber", status: "done" },
      { id: "t_fin", title: "Laporan akhir", status: "done", assignee: "naya-3a" },
      { id: "t_split", title: "Kampanye Q2", status: "done" },
    );
    const card = (taskId: string, extra: Record<string, unknown> = {}) => ({ workspaceId, board: "default", taskId, ...extra });
    await db.insert(schema.nayaCards).values([
      card("t_src", { continuedTo: "t_fin", continuedStep: "design" }),
      card("t_fin", { continuesFrom: "t_src", picEmployeeId: employeeId }),
      card("t_split"),
    ]);
    await db.insert(schema.nayaChecklistItems).values([
      card("t_fin", { title: "Hasil laporan", picEmployeeId: employeeId, status: "done" }),
      card("t_split", { title: "Laporan akhir", sourceTaskId: "t_fin", status: "done" }),
      card("t_split", { title: "Hasil akhir: Kampanye Q2", status: "done" }),
    ]);
    await db.insert(schema.nayaTeamComments).values(card("t_fin", { authorId: users.owner, body: "Sudah dikirim ke klien" }));
    const [talk] = await db.insert(schema.nayaDiscussions).values({ workspaceId, employeeId, status: "sent", board: "default", taskId: "t_fin" }).returning();

    const sent = writes.length;
    expect((await req("pm", "/tasks/t_fin", { method: "DELETE" })).status).toBe(403);
    expect((await req("employee", "/tasks/t_fin", { method: "DELETE" })).status).toBe(403);
    expect(writes).toHaveLength(sent);

    const res = await req("owner", "/tasks/t_fin", { method: "DELETE" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(writes.at(-1)).toMatchObject({ method: "DELETE", path: "/tasks/t_fin" });
    expect(cards.has("t_fin")).toBe(false);

    const where = (table: any, taskId: string) => and(eq(table.workspaceId, workspaceId), eq(table.taskId, taskId));
    expect(await row("t_fin")).toBeUndefined();
    expect(await db.select().from(schema.nayaChecklistItems).where(where(schema.nayaChecklistItems, "t_fin"))).toEqual([]);
    expect(await db.select().from(schema.nayaTeamComments).where(where(schema.nayaTeamComments, "t_fin"))).toEqual([]);
    const [discussion] = await db.select().from(schema.nayaDiscussions).where(eq(schema.nayaDiscussions.id, talk.id));
    expect(discussion).toMatchObject({ status: "sent", taskId: null });
    expect(await row("t_src")).toMatchObject({ continuedTo: null, continuedStep: null });
    // The split card's item stays, without a sub-card to open.
    const split = await db.select().from(schema.nayaChecklistItems).where(where(schema.nayaChecklistItems, "t_split"));
    expect(split.map((item: { title: string; sourceTaskId: string | null }) => [item.title, item.sourceTaskId]).sort()).toEqual([["Hasil akhir: Kampanye Q2", null], ["Laporan akhir", null]]);
    const logged = (await audits("naya.delete")).filter((entry: { resourceId: string }) => entry.resourceId === "t_fin");
    expect(logged).toMatchObject([{ actorId: users.owner, resource: "kanban_task", metadata: { title: "Laporan akhir", attachments: 2, status: "done" } }]);
  });

  test("a done card another card still waits on stays, and the bridge's reason reaches the caller whole", async () => {
    put({ id: "t_used", title: "Riset dipakai", status: "done" }, { id: "t_after", title: "Lanjutan riset", status: "ready", assignee: "naya-3a" });
    await db.insert(schema.nayaCards).values({ workspaceId, board: "default", taskId: "t_used", continuedTo: "t_after", continuedStep: "design" });
    await db.insert(schema.nayaChecklistItems).values({ workspaceId, board: "default", taskId: "t_used", title: "Hasil riset", status: "done" });

    const res = await req("admin", "/tasks/t_used", { method: "DELETE" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: STILL_USED });
    expect(cards.has("t_used")).toBe(true);
    expect(await row("t_used")).toMatchObject({ continuedTo: "t_after" });
    const { and, eq } = await import("drizzle-orm");
    expect(await db.select().from(schema.nayaChecklistItems).where(and(eq(schema.nayaChecklistItems.workspaceId, workspaceId), eq(schema.nayaChecklistItems.taskId, "t_used")))).toHaveLength(1);
    expect((await audits("naya.delete")).some((entry: { resourceId: string }) => entry.resourceId === "t_used")).toBe(false);
  });
});
