/**
 * A workspace's own edits and removals of the shared public holidays. Needs a
 * migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/holidays.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("holiday edits per workspace", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  let orm: typeof import("drizzle-orm");
  const ws: Record<"a" | "b", { id: string; token: string; pmToken: string }> = {} as any;
  // Weekdays of a year no other test uses.
  const natal = { date: "2036-12-25", name: "Hari Raya Natal", type: "national" };
  const cuti = { date: "2036-12-24", name: "Cuti Bersama Natal", type: "joint" };

  const req = (token: string, path: string, method = "GET", body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const list = async (who: "a" | "b") => (await req(ws[who].token, "/holidays?year=2036")).json();
  const idOf = async (name: string) => (await db.select().from(schema.holidays).where(orm.eq(schema.holidays.name, name)))[0].id;
  const excluded = async (who: "a" | "b", date: string) =>
    (await (await req(ws[who].token, `/holidays/check?date=${date}`)).json()).excluded;
  const clearYear = () =>
    db.delete(schema.holidays).where(orm.and(orm.gte(schema.holidays.date, "2036-01-01"), orm.lte(schema.holidays.date, "2036-12-31")));
  // What a sync does: every row of the year is replaced and gets a new id.
  const resync = async () => {
    await clearYear();
    await db.insert(schema.holidays).values([natal, cuti]);
  };

  beforeAll(async () => {
    schema = await import("@repo/database");
    orm = await import("drizzle-orm");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    const { sign } = await import("hono/jwt");
    const role = async (name: string) => {
      await db.insert(schema.roles).values({ name }).onConflictDoNothing();
      return (await db.select().from(schema.roles).where(orm.eq(schema.roles.name, name)))[0].id;
    };
    for (const who of ["a", "b"] as const) {
      const workspace = await schema.createWorkspace(db, { name: `Holiday test ${who}` });
      const token = async (name: string) => {
        const [user] = await db
          .insert(schema.users)
          .values({ workspaceId: workspace.id, email: `holiday-${name}-${workspace.id}@test.local`, name, roleId: await role(name) })
          .returning();
        return sign({ sub: user.id, role: name, workspaceId: workspace.id }, process.env.JWT_SECRET ?? "dev-secret-change-me");
      };
      ws[who] = { id: workspace.id, token: await token("Admin"), pmToken: await token("PM") };
    }
    await resync();
  });

  afterAll(async () => {
    if (!db || !ws.b) return;
    await clearYear();
    await db.delete(schema.workspaces).where(orm.inArray(schema.workspaces.id, [ws.a.id, ws.b.id]));
  });

  test("a removed holiday is a workday for that workspace only, also after a sync, until restored", async () => {
    expect(await excluded("a", cuti.date)).toBe(true);
    expect((await req(ws.a.token, `/holidays/${await idOf(cuti.name)}`, "DELETE")).status).toBe(200);
    await resync();

    const mine = await list("a");
    expect(mine.holidays.map((h: any) => h.name)).toEqual([natal.name]);
    expect(mine.hidden.map((h: any) => h.name)).toEqual([cuti.name]);
    expect(await excluded("a", cuti.date)).toBe(false);
    expect((await list("b")).holidays).toHaveLength(2);
    expect(await excluded("b", cuti.date)).toBe(true);

    expect((await req(ws.a.token, `/holidays/${await idOf(cuti.name)}/restore`, "POST")).status).toBe(200);
    expect((await list("a")).hidden).toEqual([]);
    expect(await excluded("a", cuti.date)).toBe(true);
  });

  test("an edit moves the day off and can be edited again", async () => {
    const edit = async (input: unknown) => req(ws.a.token, `/holidays/${await idOf(cuti.name)}`, "PATCH", input);
    expect((await edit({ date: "2036-12-26", name: " Libur kantor ", type: "national" })).status).toBe(200);
    await resync();
    expect((await edit({ date: "2036-12-23", name: "Libur kantor", type: "joint" })).status).toBe(200);

    expect((await list("a")).holidays.map((h: any) => [h.date, h.name, h.type, h.edited])).toEqual([
      ["2036-12-23", "Libur kantor", "joint", true],
      [natal.date, natal.name, "national", false],
    ]);
    expect(await excluded("a", "2036-12-23")).toBe(true);
    expect(await excluded("a", cuti.date)).toBe(false);
    expect(await excluded("a", "2036-12-26")).toBe(false);
    expect(await excluded("b", cuti.date)).toBe(true);
  });

  test("refuses bad input, unknown ids and roles that cannot manage", async () => {
    const path = `/holidays/${await idOf(natal.name)}`;
    expect((await req(ws.a.token, path, "PATCH", { ...natal, date: "2036-02-31" })).status).toBe(400);
    expect((await req(ws.a.token, path, "PATCH", { ...natal, name: " " })).status).toBe(400);
    expect((await req(ws.a.token, path, "PATCH", { ...natal, type: "other" })).status).toBe(400);
    expect((await req(ws.a.token, "/holidays/not-an-id", "DELETE")).status).toBe(400);
    expect((await req(ws.a.token, `/holidays/${crypto.randomUUID()}`, "DELETE")).status).toBe(404);
    expect((await req(ws.a.pmToken, path, "PATCH", natal)).status).toBe(403);
    expect((await req(ws.a.pmToken, path, "DELETE")).status).toBe(403);
    expect((await req(ws.a.pmToken, `${path}/restore`, "POST")).status).toBe(403);
  });
});
