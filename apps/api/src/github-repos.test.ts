/**
 * Repos for development work: a new private repo in the organization (or one the workspace has) for
 * a development project or a Naya card, and its developers invited and told on WhatsApp. Against a
 * fake GitHub API (fetch) and a fake WhatsApp socket. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/github-repos.test.ts
 */
import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.WHATSAPP_SEND_GAP_MS = "0";

// Imported per test: the modules open their database client on import, after DATABASE_URL is set.
test("a repo is named after its title", async () => {
  const { repoName } = await import("./modules/github/repos.js");
  expect(repoName("Website Toko Budi!")).toBe("website-toko-budi");
  expect(repoName("  Café   Ölé_app  ")).toBe("cafe-ole-app");
  expect(repoName("!!!")).toBe("project");
  expect(repoName("x".repeat(300))).toHaveLength(97);
});

test("a development card tells its agent the repo", async () => {
  const { continuation } = await import("./modules/naya/checklist.js");
  expect(continuation("development", "Toko", undefined, "acme/toko").body).toContain("Repo GitHub proyek ini: https://github.com/acme/toko");
  expect(continuation("development", "Toko").body).not.toContain("Repo GitHub");
});

describe.skipIf(!url)("repos for development work", () => {
  let db: any;
  let schema: typeof import("@repo/database");
  let workspaceId: string;
  let installationRow: string;
  const sent: { jid: string; text: string }[] = [];
  /** What the fake GitHub was asked, and repo names already taken there. */
  const calls: { method: string; path: string; body?: any }[] = [];
  const taken = new Set(["acme/website-toko"]);
  let refuseInvites = false;
  const env = { ...process.env };
  const realFetch = globalThis.fetch;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    Object.assign(process.env, { GITHUB_APP_ID: "1", GITHUB_APP_PRIVATE_KEY: privateKey.export({ type: "pkcs1", format: "pem" }).toString() });
    let nextId = 9000;
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const target = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
      if (target.hostname !== "api.github.com") return realFetch(input, init);
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path: target.pathname, body });
      if (target.pathname.endsWith("/access_tokens")) return Response.json({ token: "t", expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 });
      const create = target.pathname.match(/^\/orgs\/([^/]+)\/repos$/);
      if (create && method === "POST") {
        const fullName = `${create[1]}/${body.name}`;
        if (taken.has(fullName)) return Response.json({ message: "name already exists" }, { status: 422 });
        taken.add(fullName);
        return Response.json({ id: nextId++, name: body.name, full_name: fullName, private: true, owner: { login: create[1] } }, { status: 201 });
      }
      if (target.pathname.includes("/collaborators/") && method === "PUT") {
        return refuseInvites ? Response.json({ message: "nope" }, { status: 403 }) : Response.json({ id: 1 }, { status: 201 });
      }
      return Response.json({ message: "not faked" }, { status: 404 });
    }) as typeof fetch;

    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    workspaceId = (await schema.createWorkspace(db, { name: "Repo test" })).id;
    const [installation] = await db
      .insert(schema.githubInstallations)
      .values({ workspaceId, installationId: `inst-${workspaceId}`, accountLogin: "acme", accountType: "Organization" })
      .returning();
    installationRow = installation.id;
    await db.insert(schema.trackedRepositories).values({ workspaceId, installationId: installation.id, githubRepoId: `old-${workspaceId}`, owner: "acme", name: "lama", fullName: "acme/lama", isPrivate: true });
    for (const [name, phone, login] of [["Denis", "6281700000001", "denis"], ["Bayu", "6281700000002", null], ["Pia", "6281700000003", null]] as const) {
      const [row] = await db.insert(schema.employees).values({ workspaceId, name, phone }).returning();
      ids[name] = row.id;
      if (login) await db.insert(schema.employeeIntegrations).values({ employeeId: row.id, provider: "github", externalId: login });
    }
    const { bots } = await import("./modules/whatsapp/bot/state.js");
    bots.set(workspaceId, { workspaceId, sock: { user: { id: "6280000000000:1@s.whatsapp.net" }, sendMessage: async (jid: string, message: { text: string }) => { sent.push({ jid, text: message.text }); } } } as never);
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    const { bots } = await import("./modules/whatsapp/bot/state.js");
    bots.delete(workspaceId);
    const { eq } = await import("drizzle-orm");
    // Projects hold their members; they go before the workspace takes the employees.
    if (db && workspaceId) await db.delete(schema.projects).where(eq(schema.projects.workspaceId, workspaceId));
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    process.env = env;
  });

  const to = (name: string) => sent.filter((message) => message.jid.startsWith(name === "Denis" ? "6281700000001" : name === "Bayu" ? "6281700000002" : "6281700000003"));

  test("a new development project gets a private repo; developers are invited and told, PMs are not", async () => {
    const { createProject, syncProjectRepo } = await import("./modules/projects/service.js");
    const project = await createProject(workspaceId, {
      platform: "Direct", name: "Website Toko", type: "development", status: "ongoing", paymentType: "fixed", currency: "USD",
      feeReceived: 100, platformFeePercent: 0, paymentStatus: "pending",
      members: [{ employeeId: ids.Denis!, role: "developer", sharePercent: 40 }, { employeeId: ids.Bayu!, role: "developer", sharePercent: 30 }, { employeeId: ids.Pia!, role: "pm_sales", sharePercent: 30 }],
    }, null);
    const result = await syncProjectRepo(workspaceId, project.id, "new");
    // "acme/website-toko" was taken: the next free name.
    expect(result).toMatchObject({ fullName: "acme/website-toko-2", created: true, grant: { invited: ["Denis"], noLogin: ["Bayu"], failed: [] } });
    expect(calls.find((call) => call.path === "/orgs/acme/repos")?.body).toMatchObject({ private: true, auto_init: true });
    expect(calls.some((call) => call.method === "PUT" && call.path === "/repos/acme/website-toko-2/collaborators/denis")).toBe(true);
    expect(to("Denis").at(-1)!.text).toContain("Repo GitHub baru untuk \"Website Toko\" sudah dibuat:\nhttps://github.com/acme/website-toko-2");
    expect(to("Denis").at(-1)!.text).toContain("@denis");
    expect(to("Bayu").at(-1)!.text).toContain("Username GitHub-mu belum terdaftar");
    expect(to("Pia")).toHaveLength(0);

    const { eq } = await import("drizzle-orm");
    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(row.githubRepo).toBe("acme/website-toko-2");
    const [tracked] = await db.select().from(schema.trackedRepositories).where(eq(schema.trackedRepositories.fullName, "acme/website-toko-2"));
    expect(tracked).toMatchObject({ workspaceId, installationId: installationRow, isPrivate: true });

    // Saving again: nobody is invited or told twice, and the repo stays.
    const before = sent.length;
    const again = await syncProjectRepo(workspaceId, project.id, undefined);
    expect(again).toMatchObject({ fullName: "acme/website-toko-2", grant: { invited: [], failed: [] } });
    expect(sent.length).toBe(before);

    // Bayu's login filled in later: invited on the next save, and told that once.
    await db.insert(schema.employeeIntegrations).values({ employeeId: ids.Bayu!, provider: "github", externalId: "bayu" });
    expect(await syncProjectRepo(workspaceId, project.id, "acme/website-toko-2")).toMatchObject({ grant: { invited: ["Bayu"] } });
    expect(to("Bayu").at(-1)!.text).toContain("@bayu");
    expect(sent.length).toBe(before + 1);
  });

  test("an existing repo is only shared; an unknown one, a design project or a personal account is refused", async () => {
    const { resolveRepo, grantRepo } = await import("./modules/github/repos.js");
    expect(await resolveRepo(workspaceId, "acme/lama", "X")).toEqual({ fullName: "acme/lama", created: false });
    await expect(resolveRepo(workspaceId, "acme/tidak-ada", "X")).rejects.toThrow("tidak ada di GitHub");

    await grantRepo(workspaceId, "acme/lama", [ids.Denis!], { title: "Lanjutan Toko", created: false });
    expect(to("Denis").at(-1)!.text).toContain("\"Lanjutan Toko\" dikerjakan di repo GitHub yang sudah ada:\nhttps://github.com/acme/lama");

    refuseInvites = true;
    expect(await grantRepo(workspaceId, "acme/lama", [ids.Pia!], { title: "Lanjutan Toko" })).toMatchObject({ noLogin: ["Pia"] });
    refuseInvites = false;

    const { createProject, syncProjectRepo } = await import("./modules/projects/service.js");
    const design = await createProject(workspaceId, { platform: "Direct", name: "Logo", type: "design", status: "ongoing", paymentType: "fixed", currency: "USD", feeReceived: 0, platformFeePercent: 0, paymentStatus: "pending", members: [] }, null);
    expect(await syncProjectRepo(workspaceId, design.id, "new")).toBeNull();

    const { eq } = await import("drizzle-orm");
    // A personal account linked too: new repos still go to the organization's installation.
    const [personal] = await db.insert(schema.githubInstallations).values({ workspaceId, installationId: `personal-${workspaceId}`, accountLogin: "repodigithub", accountType: "User" }).returning();
    expect(await resolveRepo(workspaceId, "new", "Dari Org")).toMatchObject({ fullName: "acme/dari-org", created: true });
    await db.update(schema.githubInstallations).set({ isActive: false }).where(eq(schema.githubInstallations.id, personal.id));
    await db.update(schema.githubInstallations).set({ accountType: "User", accountLogin: "repodigithub" }).where(eq(schema.githubInstallations.id, installationRow));
    await expect(resolveRepo(workspaceId, "new", "Toko Baru")).rejects.toThrow("akun pribadi @repodigithub");
    // An existing repo still works from a personal account.
    expect(await resolveRepo(workspaceId, "acme/lama", "X")).toMatchObject({ created: false });
    await db.update(schema.githubInstallations).set({ accountType: "Organization", accountLogin: "acme" }).where(eq(schema.githubInstallations.id, installationRow));
  });

  test("a failed invitation is reported and tried again later", async () => {
    const { grantRepo } = await import("./modules/github/repos.js");
    const [row] = await db.insert(schema.employees).values({ workspaceId, name: "Fajar", phone: "6281700000004" }).returning();
    await db.insert(schema.employeeIntegrations).values({ employeeId: row.id, provider: "github", externalId: "fajar" });
    refuseInvites = true;
    expect(await grantRepo(workspaceId, "acme/lama", [row.id], { title: "T" })).toMatchObject({ failed: ["Fajar"] });
    expect(sent.at(-1)!.text).toContain("Undangan ke @fajar gagal dikirim");
    refuseInvites = false;
    expect(await grantRepo(workspaceId, "acme/lama", [row.id], { title: "T" })).toMatchObject({ invited: ["Fajar"] });
    expect(sent.at(-1)!.text).toContain("Undangan collaborator sudah dikirim ke @fajar");
  });
});
