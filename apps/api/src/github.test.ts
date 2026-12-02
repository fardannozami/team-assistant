/**
 * GitHub integration (M8): signature checks, normalization and attribution,
 * delivery/event dedup, tracked repositories and workspace isolation.
 * Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/github.test.ts
 */
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { normalizeEvent } from "./modules/github/events.js";
import { verifyWebhookSignature } from "./modules/github/app.js";
import { activityHint, describeCounts, previousCalendarWorkday, previousWorkday, recentCommits, reportWindow, standupWindow } from "./modules/github/digest.js";

const SECRET = "test-webhook-secret";
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;

describe("github normalization", () => {
  const repository = { id: 42, full_name: "acme/api" };

  test("commits are credited to the GitHub-verified author only, never the pusher", () => {
    const events = normalizeEvent("push", {
      repository,
      ref: "refs/heads/main",
      pusher: { name: "lead" },
      commits: [
        { id: "a1", message: "fix: login\n\nbody", timestamp: "2026-11-10T03:00:00Z", author: { username: "budi", email: "b@x" }, committer: { username: "lead" } },
        { id: "a2", message: "chore", timestamp: "2026-11-10T03:01:00Z", author: { name: "Budi", email: "budi@laptop.local" } },
        { id: "a3", message: "deps", timestamp: "2026-11-10T03:02:00Z", author: { username: "dependabot[bot]" } },
      ],
    });
    expect(events.map((e) => [e.externalId, e.actorLogin, e.title])).toEqual([
      ["commit:42:a1", "budi", "fix: login"],
      ["commit:42:a2", null, "chore"],
      ["commit:42:a3", null, "deps"],
    ]);
    expect(normalizeEvent("push", { repository, deleted: true, commits: [] })).toEqual([]);
  });

  test("pull requests, reviews, issues and comments", () => {
    const pr = { number: 7, title: "Add check-in", html_url: "u", user: { login: "sari" }, merged: true, merged_by: { login: "lead" }, merged_at: "2026-11-10T05:00:00Z" };
    const [merged] = normalizeEvent("pull_request", { repository, action: "closed", pull_request: pr, sender: { login: "someone" } });
    expect(merged).toMatchObject({ type: "pr_merged", actorLogin: "lead", externalId: "pr:42:7:merged" });

    const [opened] = normalizeEvent("pull_request", { repository, action: "opened", pull_request: { ...pr, merged: false }, sender: { login: "sari" } });
    expect(opened).toMatchObject({ type: "pr_opened", actorLogin: "sari", title: "PR #7: Add check-in" });
    expect(normalizeEvent("pull_request", { repository, action: "labeled", pull_request: pr })).toEqual([]);

    const [review] = normalizeEvent("pull_request_review", {
      repository,
      action: "submitted",
      pull_request: pr,
      review: { id: 99, state: "APPROVED", user: { login: "budi" }, submitted_at: "2026-11-10T04:00:00Z" },
    });
    expect(review).toMatchObject({ type: "pr_reviewed", actorLogin: "budi", metadata: { number: 7, state: "approved" } });

    const [comment] = normalizeEvent("issue_comment", {
      repository,
      action: "created",
      issue: { number: 7, title: "Add check-in", pull_request: {} },
      comment: { id: 5, user: { login: "bot", type: "Bot" }, created_at: "2026-11-10T04:00:00Z" },
    });
    expect(comment).toMatchObject({ type: "pr_commented", actorLogin: null });

    const [issue] = normalizeEvent("issues", { repository, action: "opened", issue: { number: 3, title: "Bug", user: { login: "sari" }, created_at: "2026-11-10T01:00:00Z" } });
    expect(issue).toMatchObject({ type: "issue_opened", externalId: "issue:42:3:opened", actorLogin: "sari" });
  });

  test("standup window covers the previous workday, in Jakarta time", () => {
    expect(previousWorkday("2026-11-11")).toBe("2026-11-10"); // Wed -> Tue
    expect(previousWorkday("2026-11-16")).toBe("2026-11-13"); // Mon -> Fri
    expect(standupWindow("2026-11-16")).toEqual({
      from: "2026-11-13",
      since: new Date("2026-11-12T17:00:00Z"),
      until: new Date("2026-11-15T17:00:00Z"),
    });
  });

  test("kemarin skips the workspace's holidays and honours workday exceptions", async () => {
    const off = new Set(["2026-11-14", "2026-11-15", "2026-11-13"]); // weekend + Friday holiday
    const isExcluded = async (d: string) => ({ excluded: off.has(d) });
    expect(await previousCalendarWorkday("2026-11-16", isExcluded)).toBe("2026-11-12"); // Mon -> Thu
    // A make-up Saturday is the last day worked.
    off.delete("2026-11-14");
    expect(await previousCalendarWorkday("2026-11-16", isExcluded)).toBe("2026-11-14");
    expect(standupWindow("2026-11-16", undefined, "2026-11-12").since).toEqual(new Date("2026-11-11T17:00:00Z"));
    // Everything off: falls back to weekdays.
    expect(await previousCalendarWorkday("2026-11-16", async () => ({ excluded: true }))).toBe("2026-11-13");
  });

  test("the daily report also covers the report day itself, up to now", () => {
    // Read on Tuesday 24 Nov at 16:30 WIB: Monday and Tuesday so far.
    expect(reportWindow("2026-11-24", new Date("2026-11-24T09:30:00Z"))).toEqual({
      from: "2026-11-23",
      since: new Date("2026-11-22T17:00:00Z"),
      until: new Date("2026-11-24T09:30:00Z"),
    });
    // A past day's report ends at that day's midnight.
    expect(reportWindow("2026-11-16", new Date("2026-11-20T00:00:00Z")).until).toEqual(new Date("2026-11-16T17:00:00Z"));
  });

  test("standup hint names notable work and counts the rest", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 10, 10, h));
    const items = [
      { type: "commit", title: "fix: login", url: null, repository: "acme/api", occurredAt: at(2) },
      { type: "commit", title: "fix: login", url: null, repository: "acme/api", occurredAt: at(3) },
      { type: "pr_commented", title: "PR #7: Add check-in", url: null, repository: "acme/api", occurredAt: at(4) },
      { type: "pr_merged", title: "PR #7: Add check-in", url: null, repository: "acme/api", occurredAt: at(5) },
    ];
    const counts = { commit: 2, pr_commented: 1, pr_merged: 1 };
    expect(describeCounts(counts)).toBe("2 commit, 1 komentar PR, 1 PR di-merge");
    expect(activityHint({ counts, items }, "2026-11-10")).toBe(
      [
        "Aktivitas GitHub kamu sejak 2026-11-10: 2 commit, 1 komentar PR, 1 PR di-merge.",
        "- fix: login (acme/api)",
        "- PR #7: Add check-in (acme/api)",
      ].join("\n"),
    );
    expect(activityHint(undefined, "2026-11-10")).toBeNull();
  });

  test("recent commits: newest three, short hash from the URL", () => {
    const commit = (n: number) => ({
      type: "commit",
      title: `commit ${n}`,
      url: `https://github.com/acme/api/commit/${String(n).repeat(40).slice(0, 40)}`,
      repository: "acme/api",
      occurredAt: new Date(Date.UTC(2026, 10, 10, n)),
    });
    const items = [commit(1), commit(4), { ...commit(5), type: "pr_merged" }, commit(2), commit(3)];
    expect(recentCommits(items).map((c) => [c.hash, c.title])).toEqual([
      ["4444444", "commit 4"],
      ["3333333", "commit 3"],
      ["2222222", "commit 2"],
    ]);
    expect(recentCommits([{ ...commit(1), url: null }])[0]!.hash).toBeNull();
  });

  test("signature verification", () => {
    expect(verifyWebhookSignature("{}", sign("{}"), SECRET)).toBe(true);
    expect(verifyWebhookSignature("{ }", sign("{}"), SECRET)).toBe(false);
    expect(verifyWebhookSignature("{}", undefined, SECRET)).toBe(false);
    expect(verifyWebhookSignature("{}", sign("{}"), "")).toBe(false);
  });
});

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("github webhooks", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  const ws: Record<"a" | "b", { id: string; token: string }> = {} as any;
  const employeeIds: Record<string, string> = {};
  const userIds: Record<string, string> = {};
  const repoIds = { tracked: String(9_000_000 + Math.floor(Math.random() * 1_000_000)), untracked: "" };
  const installationId = String(70_000_000 + Math.floor(Math.random() * 1_000_000));
  let delivery = 0;

  const req = (who: "a" | "b", path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${ws[who].token}`, ...init.headers },
    });
  const hook = (event: string, payload: Record<string, unknown>, opts: { id?: string; signature?: string } = {}) => {
    const body = JSON.stringify({ installation: { id: Number(installationId) }, ...payload });
    return app.request("/github/webhook", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-github-event": event,
        "x-github-delivery": opts.id ?? `test-${installationId}-${++delivery}`,
        "x-hub-signature-256": opts.signature ?? sign(body),
      },
    });
  };
  const push = (repoId: string, commits: Record<string, unknown>[]) =>
    hook("push", { ref: "refs/heads/main", repository: { id: Number(repoId), full_name: "acme/api" }, pusher: { name: "lead" }, commits });

  beforeAll(async () => {
    // Offline: no real App credentials, so username checks never reach GitHub.
    for (const key of ["GITHUB_APP_ID", "GITHUB_APP_SLUG", "GITHUB_APP_PRIVATE_KEY", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"]) {
      delete process.env[key];
    }
    process.env.GITHUB_WEBHOOK_SECRET = SECRET;
    repoIds.untracked = String(Number(repoIds.tracked) + 1);
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    const { sign: signJwt } = await import("hono/jwt");
    const { eq } = await import("drizzle-orm");

    for (const name of ["Owner", "Admin", "Manager", "Employee"]) {
      await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    }
    const [owner] = await db.select().from(schema.roles).where(eq(schema.roles.name, "Owner"));
    for (const who of ["a", "b"] as const) {
      const workspace = await schema.createWorkspace(db, { name: `GitHub test ${who}` });
      const [user] = await db
        .insert(schema.users)
        .values({ workspaceId: workspace.id, email: `github-${who}-${workspace.id}@test.local`, name: who, roleId: owner.id })
        .returning();
      userIds[who] = user.id;
      ws[who] = { id: workspace.id, token: await signJwt({ sub: user.id, role: "Owner", workspaceId: workspace.id }, process.env.JWT_SECRET ?? "dev-secret-change-me") };
    }
    for (const [name, phone] of [["Budi", "6281288880001"], ["Sari", "6281288880002"]] as const) {
      const res = await req("a", "/employees", { method: "POST", body: JSON.stringify({ name, phone }) });
      employeeIds[name] = (await res.json()).id;
    }

    // Linked as the setup callback would (it needs GitHub's API, so not exercised here).
    const [installation] = await db
      .insert(schema.githubInstallations)
      .values({ workspaceId: ws.a.id, installationId, accountLogin: "acme", accountType: "Organization" })
      .returning();
    for (const [id, isActive] of [[repoIds.tracked, true], [repoIds.untracked, false]] as const) {
      await db.insert(schema.trackedRepositories).values({
        workspaceId: ws.a.id,
        installationId: installation.id,
        githubRepoId: id,
        owner: "acme",
        name: `repo-${id}`,
        fullName: `acme/repo-${id}`,
        isActive,
      });
    }
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    if (db && ws.a && ws.b) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, [ws.a.id, ws.b.id]));
  });

  test("rejects bad signatures", async () => {
    const res = await hook("push", { repository: { id: 1 } }, { signature: sign("other body") });
    expect(res.status).toBe(401);
  });

  test("identity mapping validates and refuses duplicates", async () => {
    expect((await req("a", `/github/members/${employeeIds.Budi}`, { method: "PUT", body: JSON.stringify({ login: "bad login!" }) })).status).toBe(400);
    expect((await req("a", `/github/members/${employeeIds.Budi}`, { method: "PUT", body: JSON.stringify({ login: "@Budi-Dev" }) })).status).toBe(200);
    expect((await req("a", `/github/members/${employeeIds.Sari}`, { method: "PUT", body: JSON.stringify({ login: "budi-dev" }) })).status).toBe(409);
    // Another workspace cannot map A's employee.
    expect((await req("b", `/github/members/${employeeIds.Sari}`, { method: "PUT", body: JSON.stringify({ login: "sari" }) })).status).toBe(404);
  });

  test("a new member can be given their GitHub login when added (optional)", async () => {
    const add = (name: string, phone: string, githubLogin?: string | null) =>
      req("a", "/employees", { method: "POST", body: JSON.stringify({ name, phone, githubLogin }) });
    // A taken or malformed login fails before the member is created.
    expect((await add("Dobel", "6281299990001", "budi-dev")).status).toBe(409);
    expect((await add("Salah", "6281299990002", "bad login!")).status).toBe(400);
    const { employees: none } = await (await req("a", "/employees?search=Dobel")).json();
    expect(none).toEqual([]);

    const dev = await add("Dewi", "6281299990003", "@Dewi-Dev");
    expect(dev.status).toBe(201);
    const designer = await add("Fajar", "6281299990004", null);
    expect(designer.status).toBe(201);
    const { members } = await (await req("a", "/github/members")).json();
    const login = (name: string) => members.find((m: any) => m.name === name)?.login;
    expect(login("Dewi")).toBe("Dewi-Dev");
    expect(login("Fajar")).toBeNull();
  });

  test("push: attribution, delivery dedup, event dedup, untracked repos", async () => {
    const commits = [
      { id: "c1", message: "feat: x", timestamp: "2026-11-10T03:00:00Z", author: { username: "budi-dev" } },
      { id: "c2", message: "wip", timestamp: "2026-11-10T03:01:00Z", author: { name: "Budi", email: "budi@laptop" } },
      { id: "c3", message: "by sari", timestamp: "2026-11-10T03:02:00Z", author: { username: "sari-gh" } },
    ];
    const first = await push(repoIds.tracked, commits);
    expect(await first.json()).toEqual({ status: "processed", stored: 3 });

    const again = await hook("push", { ref: "refs/heads/main", repository: { id: Number(repoIds.tracked) }, commits }, { id: `fixed-${installationId}` });
    expect((await again.json()).stored).toBe(0); // same commits, new delivery
    expect((await (await hook("push", {}, { id: `fixed-${installationId}` })).json()).status).toBe("duplicate");

    expect((await (await push(repoIds.untracked, commits)).json()).reason).toBe("repository not tracked");

    const { activity } = await (await req("a", "/github/activity")).json();
    const byTitle = Object.fromEntries(activity.map((a: any) => [a.title, a]));
    expect(byTitle["feat: x"].employeeName).toBe("Budi");
    expect(byTitle["wip"].employeeId).toBeNull(); // name/email alone is not evidence
    expect(byTitle["by sari"]).toMatchObject({ employeeId: null, actorLogin: "sari-gh" });
  });

  test("mapping later claims past activity; remapping releases it", async () => {
    await req("a", `/github/members/${employeeIds.Sari}`, { method: "PUT", body: JSON.stringify({ login: "sari-gh" }) });
    let { activity } = await (await req("a", `/github/activity?employeeId=${employeeIds.Sari}`)).json();
    expect(activity.map((a: any) => a.title)).toEqual(["by sari"]);

    await req("a", `/github/members/${employeeIds.Sari}`, { method: "PUT", body: JSON.stringify({ login: null }) });
    ({ activity } = await (await req("a", `/github/activity?employeeId=${employeeIds.Sari}`)).json());
    expect(activity).toEqual([]);
    const { members } = await (await req("a", "/github/members")).json();
    expect(members.find((m: any) => m.employeeId === employeeIds.Budi).login).toBe("Budi-Dev");
  });

  test("PR merge goes to the merger; summary counts; isolation", async () => {
    const pr = { number: 12, title: "Ship it", html_url: "u", user: { login: "sari-gh" }, merged: true, merged_by: { login: "budi-dev" }, merged_at: "2026-11-11T05:00:00Z" };
    const res = await hook("pull_request", { action: "closed", pull_request: pr, repository: { id: Number(repoIds.tracked) }, sender: { login: "budi-dev" } });
    expect((await res.json()).stored).toBe(1);

    const { summary } = await (await req("a", "/github/activity/summary?days=3650")).json();
    expect(summary).toEqual([{ employeeId: employeeIds.Budi, employeeName: "Budi", counts: { commit: 1, pr_merged: 1 } }]);

    expect((await (await req("b", "/github/activity")).json()).activity).toEqual([]);
    expect((await (await req("b", "/github/status")).json()).repositories).toEqual([]);
  });

  test("standup activity: mapped employees, by standup window", async () => {
    const { standupActivity } = await import("./modules/github/service.js");
    const tue = await standupActivity(ws.a.id, "2026-11-11");
    expect([...tue.byEmployee.keys()]).toEqual([employeeIds.Budi!]);
    expect(tue.byEmployee.get(employeeIds.Budi!)!.counts).toEqual({ commit: 1 });

    const wed = await standupActivity(ws.a.id, "2026-11-12", [employeeIds.Budi!, employeeIds.Sari!]);
    expect(wed.byEmployee.get(employeeIds.Budi!)!.counts).toEqual({ pr_merged: 1 });
    expect((await standupActivity(ws.b.id, "2026-11-11")).byEmployee.size).toBe(0);
    expect((await standupActivity(ws.a.id, "2026-11-11", [])).byEmployee.size).toBe(0);
  });

  test("tracking toggle and uninstall", async () => {
    const { repositories } = await (await req("a", "/github/status")).json();
    const tracked = repositories.find((r: any) => r.githubRepoId === repoIds.tracked);
    expect((await req("b", `/github/repositories/${tracked.id}`, { method: "PATCH", body: JSON.stringify({ isActive: false }) })).status).toBe(404);
    expect((await req("a", `/github/repositories/${tracked.id}`, { method: "PATCH", body: JSON.stringify({ isActive: false }) })).status).toBe(200);
    expect((await (await push(repoIds.tracked, [{ id: "c9", message: "late" }])).json()).reason).toBe("repository not tracked");

    await hook("installation", { action: "deleted" });
    expect((await (await req("a", "/github/status")).json()).installations).toEqual([]);
    expect((await (await push(repoIds.tracked, [{ id: "c10", message: "after" }])).json()).reason).toBe("installation not linked");
  });

  test("an install link can only be redeemed by the admin who started it", async () => {
    const { sign: signJwt } = await import("hono/jwt");
    const secret = `${process.env.JWT_SECRET ?? "dev-secret-change-me"}:github-install`;
    const exp = Math.floor(Date.now() / 1000) + 600;
    const linkFor = (who: "a" | "b", purpose = "github-link") =>
      signJwt({ purpose, workspaceId: ws[who].id, sub: userIds[who], installationId: "123", exp }, secret);
    const redeem = (who: "a" | "b", token: string) =>
      req(who, "/github/link", { method: "POST", body: JSON.stringify({ token }) });

    // Workspace A's admin sends their install link to B's org owner: B's
    // browser gets the link token, but only A's own session could redeem it.
    expect((await redeem("b", await linkFor("a"))).status).toBe(403);
    expect((await redeem("a", "forged")).status).toBe(400);
    // The install state itself is not a link token.
    expect((await redeem("a", await linkFor("a", "github-install"))).status).toBe(400);
  });

  test("setup callback rejects a forged state", async () => {
    const res = await app.request(`/github/setup?installation_id=${installationId}&setup_action=install&state=forged&code=x`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("github_error=");
  });
});
