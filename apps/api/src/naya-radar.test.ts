/**
 * Job Radar end to end: the sync (every source's HTTP mocked), the list with its filters, counts and
 * pages, the workspace's marks, keeping marked openings once their source drops them, the refresh
 * cooldown, and who may use it. Needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/naya-radar.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
// Loaded up front, not in beforeAll: the first import of the app can take longer than a hook may.
const loaded = url ? await import("./index.js") : null;

const recent = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** What each source lists; tests change it between syncs. */
const feed = {
  greenhouse: [
    { id: 1, title: "Staff Product Designer, AI Models", company_name: "GitLab", location: { name: "Remote, EMEA" }, first_published: recent(1) },
    { id: 2, title: "Senior Backend Engineer (Go)", company_name: "GitLab", location: { name: "Remote" }, first_published: recent(2) },
    { id: 3, title: "Benelux Account Executive", company_name: "GitLab", location: { name: "Remote" }, first_published: recent(1) },
    { id: 4, title: "Frontend Engineer", company_name: "GitLab", location: { name: "Berlin (Hybrid)" }, first_published: recent(1) },
  ],
  himalayas: [
    { title: "Senior UI/UX Designer", companyName: "Nusantara Labs", locationRestrictions: ["Indonesia"], categories: ["UX-Designer", "Figma"], description: "<p>Design <b>mobile</b> apps.</p><script>x()</script>", pubDate: Math.floor(Date.now() / 1000) - 3 * 86400, guid: "https://himalayas.app/companies/nusantara/jobs/senior-ui-ux-designer" },
    { title: "Staff Product Designer, AI Models (Remote)", companyName: "GitLab Inc.", locationRestrictions: ["Poland"], pubDate: Math.floor(Date.now() / 1000), guid: "https://himalayas.app/companies/gitlab/jobs/staff-product-designer" },
    { title: "Graphic Designer", companyName: "Print House", pubDate: Math.floor(Date.now() / 1000), guid: "https://himalayas.app/companies/print/jobs/graphic" },
  ] as Record<string, unknown>[],
  jobicy: [
    { id: 11, url: "https://jobicy.com/jobs/11-full-stack", jobTitle: "Full-Stack Developer", companyName: "Kopi Digital", jobIndustry: ["Programming"], jobType: ["Full-Time"], jobGeo: "APAC", jobDescription: "<p>Next.js &amp; Go</p>", pubDate: recent(4), salaryMin: 3000, salaryMax: 4500, salaryCurrency: "USD", salaryPeriod: "monthly" },
    { id: 12, url: "https://jobicy.com/jobs/12-motion", jobTitle: "Motion Designer", companyName: "Reel Co", pubDate: recent(1) },
    { id: 13, url: "https://jobicy.com/out?to=https%3A%2F%2Fwww.upwork.com%2Fjobs%2F~01", jobTitle: "Backend Developer", companyName: "Someone", pubDate: recent(1) },
  ] as Record<string, unknown>[],
  wwrDesign: `<rss><channel><item><title>Rasa Studio: Product Designer</title><region>Anywhere in the World</region><type>Full-Time</type><description>&lt;p&gt;Shape our product.&lt;/p&gt;</description><pubDate>${new Date(Date.now() - 5 * 86_400_000).toUTCString()}</pubDate><guid>https://weworkremotely.com/remote-jobs/rasa-product-designer</guid></item></channel></rss>`,
  remoteok: [
    { legal: "Terms" },
    { id: "21", position: "React Native Developer", company: "Mobile Co", tags: ["react native", "ios"], location: "Worldwide", salary_min: 60000, salary_max: 90000, url: "https://remoteok.com/remote-jobs/21", date: recent(6), description: "<p>Ship apps</p>" },
    { id: "22", position: "Frontend Developer", company: "Agency", url: "https://www.upwork.com/freelance-jobs/apply/22", date: recent(1) },
  ] as Record<string, unknown>[] | null,
  /** Ashby's "notion" board (every other board answers empty); empty until the Ashby and Dribbble test. */
  ashby: [] as Record<string, unknown>[],
  dribbble: "<rss><channel></channel></rss>",
  remotive: [
    { id: 31, url: "https://remotive.com/remote-jobs/software-dev/senior-python-31", title: "Senior Python Developer", company_name: "Snake Inc", tags: ["python"], job_type: "full_time", publication_date: recent(2).slice(0, 19), candidate_required_location: "Worldwide", description: "<p>Python</p>" },
  ],
};
const requests: string[] = [];

function respond(input: string, body: unknown, status = 200, type = "application/json"): Response {
  const response = new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": type } });
  return Object.defineProperty(response, "url", { value: input });
}

/** Answers every source the sync reads, from `feed`. */
async function mockFetch(input: string | URL | Request): Promise<Response> {
  const target = String(input instanceof Request ? input.url : input);
  requests.push(target);
  const greenhouseList = target.match(/boards-api\.greenhouse\.io\/v1\/boards\/([^/]+)\/jobs$/);
  if (greenhouseList) return respond(target, { jobs: greenhouseList[1] === "gitlab" ? feed.greenhouse.map((job) => ({ ...job, absolute_url: `https://about.gitlab.com/jobs/${job.id}` })) : [] });
  const greenhouseJob = target.match(/boards\/gitlab\/jobs\/(\d+)$/);
  if (greenhouseJob) return respond(target, { content: `&lt;p&gt;GitLab job ${greenhouseJob[1]}&lt;/p&gt;`, departments: [{ name: "Engineering" }] });
  if (target.startsWith("https://himalayas.app/jobs/api/search")) return respond(target, { jobs: feed.himalayas });
  if (target.startsWith("https://jobicy.com/api/v2/remote-jobs")) return respond(target, { jobs: target.includes("industry=dev") ? feed.jobicy : [] });
  if (target === "https://weworkremotely.com/categories/remote-design-jobs.rss") return respond(target, feed.wwrDesign, 200, "application/rss+xml");
  if (target.startsWith("https://weworkremotely.com/categories/")) return respond(target, "<rss><channel></channel></rss>", 200, "application/rss+xml");
  if (target === "https://remoteok.com/api") return feed.remoteok ? respond(target, feed.remoteok) : respond(target, "<html>Just a moment...</html>", 503, "text/html");
  if (target === "https://remotive.com/api/remote-jobs") return respond(target, { jobs: feed.remotive });
  const ashbyBoard = target.match(/^https:\/\/api\.ashbyhq\.com\/posting-api\/job-board\/([^?]+)\?includeCompensation=true$/);
  if (ashbyBoard) return respond(target, { apiVersion: "1", jobs: ashbyBoard[1] === "notion" ? feed.ashby : [] });
  if (target === "https://dribbble.com/jobs.rss") return respond(target, feed.dribbble, 200, "application/rss+xml");
  return respond(target, { error: "unexpected" }, 404);
}

describe.skipIf(!url)("job radar", () => {
  let app: typeof import("./index.js").app;
  let db: any;
  let schema: typeof import("@repo/database");
  let drizzle: typeof import("drizzle-orm");
  const tokens: Record<string, string> = {};
  const workspaces: string[] = [];
  const realFetch = globalThis.fetch;

  const req = (who: string, path: string, init: RequestInit = {}) =>
    app.request(`/naya/radar${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${tokens[who]}`, ...init.headers } });
  const list = async (who: string, query = "") => {
    const response = await req(who, query ? `?${query}` : "");
    expect(response.status).toBe(200);
    return response.json();
  };
  const mark = (who: string, id: string, body: unknown) => req(who, `/${id}/mark`, { method: "PUT", body: JSON.stringify(body) });
  const sync = () =>
    app.request("/naya/radar/sync", {
      method: "POST",
      body: "{}",
      headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaces[0]! },
    });
  /** Makes every source due again, as if the last sync was `minutes` ago. */
  const age = async (minutes: number) => {
    await db.update(schema.nayaRadarSources).set({ lastAttemptAt: new Date(Date.now() - minutes * 60_000) });
  };
  const idOf = async (title: string) => (await list("pm", `q=${encodeURIComponent(title)}&mark=all`)).jobs.find((job: { title: string }) => job.title === title)?.id
    ?? (await db.select().from(schema.nayaRadarJobs).where(drizzle.eq(schema.nayaRadarJobs.title, title)))[0]?.id;

  beforeAll(async () => {
    schema = await import("@repo/database");
    drizzle = await import("drizzle-orm");
    db = schema.createDbClient(url!);
    app = loaded!.app;
    const { sign } = await import("hono/jwt");
    const { eq } = drizzle;
    // The openings are server-wide: start from none.
    await db.delete(schema.nayaRadarMarks);
    await db.delete(schema.nayaRadarJobs);
    await db.delete(schema.nayaRadarSources);
    for (const name of ["Owner", "Admin", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    const roleId = async (name: string) => (await db.select().from(schema.roles).where(eq(schema.roles.name, name)))[0].id;
    const secret = process.env.JWT_SECRET ?? "dev-secret-change-me";
    for (const [key, ws, role] of [["owner", 0, "Owner"], ["admin", 0, "Admin"], ["pm", 0, "PM"], ["employee", 0, "Employee"], ["other", 1, "Owner"]] as const) {
      if (!workspaces[ws]) workspaces[ws] = (await schema.createWorkspace(db, { name: `Radar test ${ws}` })).id;
      const [user] = await db.insert(schema.users).values({ workspaceId: workspaces[ws], email: `radar-${key}-${workspaces[ws]}@test.local`, name: `Radar ${key}`, roleId: await roleId(role) }).returning();
      tokens[key] = await sign({ sub: user.id, role, workspaceId: workspaces[ws] }, secret);
    }
    globalThis.fetch = mockFetch as typeof fetch;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    const { inArray } = await import("drizzle-orm");
    if (db) {
      await db.delete(schema.nayaRadarMarks);
      await db.delete(schema.nayaRadarJobs);
      await db.delete(schema.nayaRadarSources);
      if (workspaces.length) await db.delete(schema.workspaces).where(inArray(schema.workspaces.id, workspaces));
    }
  });

  test("only Owner, Admin and PM (as Job Analyzer); the sync only for the worker", async () => {
    expect((await req("employee", "")).status).toBe(403);
    expect((await req("employee", "/refresh", { method: "POST" })).status).toBe(403);
    expect((await mark("employee", crypto.randomUUID(), { saved: true })).status).toBe(403);
    expect((await req("owner", "/sync", { method: "POST" })).status).toBe(403);
    for (const who of ["owner", "admin", "pm"]) expect((await req(who, "")).status).toBe(200);
  });

  test("before the first sync the list is empty and nothing has synced", async () => {
    const data = await list("pm");
    expect(data).toMatchObject({ jobs: [], total: 0, lastSyncedAt: null, refreshAvailableAt: null, counts: { category: { all: 0, uiux: 0, developer: 0 }, mark: { all: 0, saved: 0, applied: 0 } } });
    expect(data.sources.map((source: { id: string }) => source.id)).toEqual(["greenhouse", "ashby", "himalayas", "weworkremotely", "jobicy", "dribbble", "remoteok", "remotive"]);
  });

  test("the sync keeps remote UI/UX and developer openings once each: no sales, graphic design, hybrid or Upwork", async () => {
    const response = await sync();
    expect(response.status).toBe(200);
    const report = await response.json();
    expect(report.sources.every((source: { status: string }) => source.status === "ok")).toBe(true);
    expect(report.inserted).toBe(7);
    const data = await list("pm", "limit=100");
    const titles = data.jobs.map((job: { title: string }) => job.title).sort();
    expect(titles).toEqual(["Full-Stack Developer", "Product Designer", "React Native Developer", "Senior Backend Engineer (Go)", "Senior Python Developer", "Senior UI/UX Designer", "Staff Product Designer, AI Models"]);
    expect(data.counts.category).toEqual({ all: 7, uiux: 3, developer: 4 });
    expect(data.jobs.some((job: { url: string }) => /upwork/i.test(job.url))).toBe(false);
    // The GitLab design opening is on Greenhouse and Himalayas: the company's own board is kept.
    expect(data.jobs.filter((job: { title: string }) => job.title.startsWith("Staff Product Designer"))).toMatchObject([{ source: "greenhouse", sourceLabel: "Greenhouse", company: "GitLab" }]);
    const ux = data.jobs.find((job: { title: string }) => job.title === "Senior UI/UX Designer");
    expect(ux).toMatchObject({ category: "uiux", source: "himalayas", location: "Indonesia", summary: "Design mobile apps.", isActive: true, saved: false, applied: false, note: null });
    expect(data.jobs.find((job: { title: string }) => job.title === "Full-Stack Developer")).toMatchObject({ salary: "USD 3.000–4.500 per bulan", jobType: "full-time" });
    expect(data.jobs.find((job: { title: string }) => job.title === "Senior Backend Engineer (Go)")).toMatchObject({ summary: "GitLab job 2", tags: ["Engineering"] });
    expect(data.lastSyncedAt).not.toBeNull();
    expect(data.sources.find((source: { id: string }) => source.id === "greenhouse").count).toBe(2);
    // Newest first.
    expect(data.jobs[0].title).toBe("Staff Product Designer, AI Models");
  });

  test("filters: category, source, search (title, company, tag) and pages", async () => {
    expect((await list("pm", "category=uiux")).jobs.map((job: { category: string }) => job.category)).toEqual(["uiux", "uiux", "uiux"]);
    const developer = await list("pm", "category=developer");
    expect(developer.total).toBe(4);
    expect(developer.counts.category).toEqual({ all: 7, uiux: 3, developer: 4 });
    expect((await list("pm", "source=greenhouse")).jobs).toHaveLength(2);
    expect((await list("pm", "source=nope")).total).toBe(7);
    expect((await list("pm", "q=kopi")).jobs.map((job: { title: string }) => job.title)).toEqual(["Full-Stack Developer"]);
    expect((await list("pm", "q=react%20native")).jobs.map((job: { title: string }) => job.title)).toEqual(["React Native Developer"]);
    expect((await list("pm", "q=figma")).jobs.map((job: { title: string }) => job.title)).toEqual(["Senior UI/UX Designer"]);
    expect((await list("pm", "q=100%25")).total).toBe(0);
    const search = await list("pm", "q=designer&category=developer");
    expect(search.total).toBe(0);
    expect(search.counts.category).toEqual({ all: 3, uiux: 3, developer: 0 });
    const first = await list("pm", "limit=3");
    expect(first).toMatchObject({ total: 7, offset: 0, limit: 3, nextOffset: 3 });
    const last = await list("pm", "limit=3&offset=6");
    expect(last).toMatchObject({ nextOffset: null });
    expect(last.jobs).toHaveLength(1);
    const all = [...first.jobs, ...(await list("pm", "limit=3&offset=3")).jobs, ...last.jobs].map((job: { id: string }) => job.id);
    expect(new Set(all).size).toBe(7);
  });

  test("marks: saved and applied independently, with a note, shared by the workspace only", async () => {
    const designer = await idOf("Senior UI/UX Designer");
    const python = await idOf("Senior Python Developer");
    const saved = await mark("pm", designer, { saved: true });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ id: designer, saved: true, applied: false, note: null, markedByName: "Radar pm" });
    expect(await (await mark("admin", python, { applied: true, note: "  Raka melamar 28/12  " })).json()).toMatchObject({ saved: false, applied: true, note: "Raka melamar 28/12", markedByName: "Radar admin" });
    expect(await (await mark("owner", designer, { applied: true })).json()).toMatchObject({ saved: true, applied: true, markedByName: "Radar owner" });

    const savedList = await list("pm", "mark=saved");
    expect(savedList.jobs.map((job: { id: string }) => job.id)).toEqual([designer]);
    expect(savedList.counts.mark).toEqual({ all: 7, saved: 1, applied: 2 });
    const applied = await list("pm", "mark=applied");
    expect(applied.jobs.map((job: { title: string }) => job.title).sort()).toEqual(["Senior Python Developer", "Senior UI/UX Designer"]);
    expect(applied.jobs.find((job: { id: string }) => job.id === python)).toMatchObject({ applied: true, saved: false, note: "Raka melamar 28/12", markedByName: "Radar admin" });
    expect((await list("pm", "mark=applied&category=uiux")).counts.mark).toEqual({ all: 3, saved: 1, applied: 1 });
    expect((await list("pm", "mark=applied")).counts.category).toEqual({ all: 2, uiux: 1, developer: 1 });

    // Another workspace sees the same openings but none of these marks.
    const other = await list("other", "limit=100");
    expect(other.total).toBe(7);
    expect(other.counts.mark).toEqual({ all: 7, saved: 0, applied: 0 });
    expect(other.jobs.find((job: { id: string }) => job.id === designer)).toMatchObject({ saved: false, applied: false, note: null, markedByName: null });
    expect((await mark("other", designer, { saved: true })).status).toBe(200);
    expect((await list("pm", "mark=saved")).counts.mark.saved).toBe(1);
    expect((await list("other", "mark=saved")).jobs.map((job: { id: string }) => job.id)).toEqual([designer]);
  });

  test("marks: validation, unknown openings, and the row goes once nothing is left on it", async () => {
    const python = await idOf("Senior Python Developer");
    expect((await mark("pm", python, {})).status).toBe(400);
    expect((await mark("pm", python, { saved: "yes" })).status).toBe(400);
    expect((await mark("pm", python, { note: "x".repeat(1001) })).status).toBe(400);
    expect((await mark("pm", python, { other: true })).status).toBe(400);
    expect((await mark("pm", crypto.randomUUID(), { saved: true })).status).toBe(404);
    expect((await mark("pm", "not-a-uuid", { saved: true })).status).toBe(404);

    const rows = async () => db.select().from(schema.nayaRadarMarks).where(drizzle.and(drizzle.eq(schema.nayaRadarMarks.jobId, python), drizzle.eq(schema.nayaRadarMarks.workspaceId, workspaces[0]!)));
    expect(await (await mark("pm", python, { applied: false })).json()).toMatchObject({ saved: false, applied: false, note: "Raka melamar 28/12" });
    expect(await rows()).toHaveLength(1);
    expect(await (await mark("pm", python, { note: "   " })).json()).toMatchObject({ saved: false, applied: false, note: null, markedByName: null, markedAt: null });
    expect(await rows()).toHaveLength(0);
    // A note alone keeps a row.
    expect(await (await mark("pm", python, { note: "Cek lagi minggu depan" })).json()).toMatchObject({ saved: false, applied: false, note: "Cek lagi minggu depan" });
    expect(await rows()).toHaveLength(1);
    expect(await (await mark("pm", python, { note: null })).json()).toMatchObject({ note: null });
    expect(await rows()).toHaveLength(0);
  });

  test("an opening its source dropped turns inactive: gone from the list, kept under its marks, never deleted while marked", async () => {
    const designer = await idOf("Senior UI/UX Designer");
    const wwr = await idOf("Product Designer");
    // Himalayas no longer lists the marked designer opening, nor the GitLab twin; WWR drops its one opening.
    feed.himalayas = feed.himalayas.filter((job) => job.title === "Graphic Designer");
    const wwrDesign = feed.wwrDesign;
    feed.wwrDesign = "<rss><channel></channel></rss>";
    await age(180);
    const report = await (await sync()).json();
    expect(report.deactivated).toBe(2);
    const all = await list("pm", "limit=100");
    expect(all.jobs.map((job: { id: string }) => job.id)).not.toContain(designer);
    expect(all.counts.category).toEqual({ all: 5, uiux: 1, developer: 4 });
    const saved = await list("pm", "mark=saved");
    expect(saved.jobs).toMatchObject([{ id: designer, isActive: false, saved: true, applied: true }]);
    expect(saved.counts.mark).toEqual({ all: 5, saved: 1, applied: 1 });

    // Unseen for 10 days: kept, within the default 14-day retention.
    await db.update(schema.nayaRadarJobs).set({ lastSeenAt: new Date(Date.now() - 10 * 86_400_000) }).where(drizzle.eq(schema.nayaRadarJobs.isActive, false));
    await age(180);
    expect((await (await sync()).json()).purged).toBe(0);
    // NAYA_RADAR_RETENTION_DAYS=7: past it, the unmarked inactive one is deleted, the marked one stays.
    process.env.NAYA_RADAR_RETENTION_DAYS = "7";
    let later: { purged: number };
    try {
      await age(180);
      later = await (await sync()).json();
    } finally {
      delete process.env.NAYA_RADAR_RETENTION_DAYS;
    }
    expect(later.purged).toBe(1);
    const left = await db.select({ id: schema.nayaRadarJobs.id }).from(schema.nayaRadarJobs).where(drizzle.inArray(schema.nayaRadarJobs.id, [designer, wwr]));
    expect(left.map((row: { id: string }) => row.id)).toEqual([designer]);
    expect((await list("other", "mark=saved")).jobs).toMatchObject([{ id: designer, isActive: false }]);

    // Listed again: active again, marks intact.
    feed.wwrDesign = wwrDesign;
    feed.himalayas = [{ title: "Senior UI/UX Designer", companyName: "Nusantara Labs", locationRestrictions: ["Indonesia"], pubDate: Math.floor(Date.now() / 1000) - 3 * 86400, guid: "https://himalayas.app/companies/nusantara/jobs/senior-ui-ux-designer" }];
    await age(180);
    await sync();
    expect((await list("pm", "mark=saved")).jobs).toMatchObject([{ id: designer, isActive: true, saved: true, applied: true, summary: "Design mobile apps." }]);
  });

  test("a failing source does not stop the others, and its openings are not marked inactive", async () => {
    feed.remoteok = null;
    await age(180);
    const report = await (await sync()).json();
    const remoteOk = report.sources.find((source: { id: string }) => source.id === "remoteok");
    expect(remoteOk).toMatchObject({ status: "error" });
    expect(remoteOk.error).toContain("HTTP 503");
    expect(report.sources.filter((source: { status: string }) => source.status === "ok").length).toBeGreaterThanOrEqual(4);
    const data = await list("pm", "source=remoteok");
    expect(data.jobs.map((job: { title: string }) => job.title)).toEqual(["React Native Developer"]);
    expect(data.sources.find((source: { id: string }) => source.id === "remoteok").error).toContain("HTTP 503");
    feed.remoteok = [{ legal: "Terms" }];
  });

  test("a scheduled sync skips sources read recently; Remotive at most every six hours", async () => {
    await age(60);
    const report = await (await sync()).json();
    expect(report.sources.every((source: { status: string }) => source.status === "skipped")).toBe(true);
    expect(requests.length).toBeGreaterThan(0);
  });

  test("Segarkan waits five minutes after the last sync, then syncs (Remotive stays on its own interval)", async () => {
    await age(1);
    const early = await req("pm", "/refresh", { method: "POST" });
    expect(early.status).toBe(429);
    const body = await early.json();
    expect(body.error).toMatch(/Coba lagi dalam [1-4] menit/);
    expect(body.retryAfterSeconds).toBeGreaterThan(180);
    expect(early.headers.get("retry-after")).toBe(String(body.retryAfterSeconds));
    expect((await list("pm")).refreshAvailableAt).not.toBeNull();

    // 16 minutes: past the cooldown and Remote OK's own 15 minutes, still inside Remotive's six hours.
    await age(16);
    const before = requests.length;
    const refreshed = await req("pm", "/refresh", { method: "POST" });
    expect(refreshed.status).toBe(200);
    const result = await refreshed.json();
    expect(result.ok).toBe(true);
    expect(result.report.sources.find((source: { id: string }) => source.id === "remotive").status).toBe("skipped");
    expect(result.report.sources.find((source: { id: string }) => source.id === "greenhouse").status).toBe("ok");
    expect(requests.slice(before).some((target) => target.includes("remotive.com"))).toBe(false);
    expect(new Date(result.refreshAvailableAt).getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
    // The Remote OK opening left its feed in the last test's reset: it is inactive now, and unmarked.
    expect((await list("pm", "source=remoteok")).total).toBe(0);
    expect((await req("pm", "/refresh", { method: "POST" })).status).toBe(429);
  });
  test("Ashby and Dribbble: Remote only, UI/UX and developer only, one copy of a twin (the company board's)", async () => {
    const ashbyJob = (id: string, title: string, workplaceType: string | null, location: string, isRemote = true) => ({
      id, title, workplaceType, isRemote, location, secondaryLocations: [], isListed: true, employmentType: "FullTime", department: "Product", team: "Design",
      publishedAt: recent(2), jobUrl: `https://jobs.ashbyhq.com/notion/${id}`, descriptionHtml: `<p>${title} at Notion</p>`,
      shouldDisplayCompensationOnJobPostings: true, compensation: { compensationTierSummary: "$160K – $200K", scrapeableCompensationSalarySummary: null },
    });
    feed.ashby = [
      ashbyJob("n1", "Product Designer, Mobile", "Remote", "Americas"),
      ashbyJob("n2", "Senior Frontend Engineer", "Hybrid", "New York"),
      ashbyJob("n3", "Backend Engineer", "OnSite", "San Francisco"),
      ashbyJob("n4", "Staff Fullstack Engineer", null, "Remote - Europe"),
      ashbyJob("n5", "Brand Designer", "Remote", "Remote"),
      ashbyJob("n6", "Account Executive", "Remote", "Remote"),
    ];
    const item = (id: number, heading: string, creator: string) => `<item><title>${heading}</title><description><![CDATA[]]></description><dc:creator>${creator}</dc:creator><pubDate>${new Date(Date.now() - 86_400_000).toUTCString()}</pubDate><link>https://dribbble.com/jobs/${id}-Role?source=feed</link><guid>https://dribbble.com/jobs/${id}-Role?1</guid></item>`;
    feed.dribbble = `<rss><channel>${[
      item(501, "HeartStamp is hiring for a position of UX UI Design Lead in Remote", "HeartStamp"),
      item(502, "Pika is hiring for a position of Senior Product Designer in Palo Alto, CA", "Pika"),
      item(503, "Superark is hiring for a position of Brand &amp; Performance Designer in Remote", "Superark"),
      item(504, "CRAE GROUP is hiring for a position of Graphic Designer in Remote", "CRAE GROUP"),
      item(505, "Notion is hiring for a position of Product Designer, Mobile in Remote", "Notion"),
    ].join("")}</channel></rss>`;
    await age(180);
    const report = await (await sync()).json();
    // listed: what the adapter hands over (remote only); kept: what the classifier keeps of it.
    expect(report.sources.find((source: { id: string }) => source.id === "ashby")).toMatchObject({ status: "ok", listed: 4, kept: 2 });
    expect(report.sources.find((source: { id: string }) => source.id === "dribbble")).toMatchObject({ status: "ok", listed: 4, kept: 2 });

    const fromAshby = await list("pm", "source=ashby");
    expect(fromAshby.jobs.map((job: { title: string }) => job.title).sort()).toEqual(["Product Designer, Mobile", "Staff Fullstack Engineer"]);
    expect(fromAshby.jobs.find((job: { title: string }) => job.title === "Product Designer, Mobile")).toMatchObject({
      category: "uiux", company: "Notion", sourceLabel: "Ashby", location: "Remote · Americas", salary: "$160K – $200K", jobType: "full-time",
      url: "https://jobs.ashbyhq.com/notion/n1", summary: "Product Designer, Mobile at Notion",
    });
    expect(fromAshby.jobs.find((job: { title: string }) => job.title === "Staff Fullstack Engineer")).toMatchObject({ category: "developer", location: "Remote - Europe" });
    // Dribbble: the remote UI/UX opening only; Notion's twin is kept from Ashby, the board listed first.
    const fromDribbble = await list("pm", "source=dribbble");
    expect(fromDribbble.jobs).toMatchObject([{ title: "UX UI Design Lead", company: "HeartStamp", category: "uiux", location: "Remote", sourceLabel: "Dribbble", url: "https://dribbble.com/jobs/501-Role" }]);
    expect(fromDribbble.sources.find((source: { id: string }) => source.id === "ashby").count).toBe(2);
    const titles = (await list("pm", "limit=100")).jobs.map((job: { title: string }) => job.title);
    for (const gone of ["Senior Frontend Engineer", "Backend Engineer", "Brand Designer", "Account Executive", "Senior Product Designer", "Brand & Performance Designer", "Graphic Designer"]) expect(titles).not.toContain(gone);
    expect(titles.filter((title: string) => title === "Product Designer, Mobile")).toHaveLength(1);
  });
});
