/**
 * Job Radar rules without a database: what is UI/UX, what is developer, what is never kept (sales,
 * graphic design, Upwork), remote wording, the HTML-to-text summary, deduplication and the source formats.
 */
import { describe, expect, test } from "bun:test";
import {
  classifyRadarJob,
  cleanTags,
  dateOf,
  dedupeKeyOf,
  dedupeRadarJobs,
  isRemoteText,
  isUpwork,
  keepRadarJobs,
  normalizeCompany,
  normalizeJobType,
  normalizeTitle,
  plainText,
  salaryText,
  type RadarCandidate,
} from "./modules/naya/radar-classify.js";
import { RADAR_SOURCES, greenhouse, wwrCandidates, type RadarFetchContext } from "./modules/naya/radar-sources.js";

const candidate = (over: Partial<RadarCandidate> & Pick<RadarCandidate, "externalId" | "title">): RadarCandidate => ({
  company: "Acme",
  location: "Remote",
  salary: null,
  jobType: null,
  tags: [],
  url: `https://jobs.example.com/${over.externalId}`,
  summary: null,
  postedAt: new Date("2026-12-20T00:00:00Z"),
  ...over,
});

describe("categories", () => {
  test("UI/UX titles", () => {
    for (const title of ["UI/UX Designer", "Senior UX/UI Designer", "UI UX Designer (Mobile)", "Product Designer", "Staff Product Designer, AI Models", "Lead UX Designer", "UI Designer", "UX Researcher", "Senior Interaction Designer", "Design Systems Designer", "Product Design Manager"]) {
      expect([title, classifyRadarJob(title)]).toEqual([title, "uiux"]);
    }
  });

  test("developer titles", () => {
    for (const title of ["Senior Frontend Engineer", "Front-End Developer", "Backend Engineer (Go)", "Back End Developer", "Full-Stack Developer", "Fullstack Engineer", "Software Engineer II", "Senior Software Developer", "Web Developer", "Mobile Developer", "iOS Engineer", "Android Developer", "Senior React Engineer", "Vue.js Developer", "TypeScript Engineer", "Node.js Developer", "Python Developer", "Golang Engineer", "Rust Engineer", "DevOps Engineer", "Platform Engineer", "Site Reliability Engineer", ".NET Developer", "C++ Developer"]) {
      expect([title, classifyRadarJob(title)]).toEqual([title, "developer"]);
    }
  });

  test("word boundaries: Benelux is not UX, Trust is not Rust", () => {
    expect(classifyRadarJob("Benelux Account Executive")).toBeNull();
    expect(classifyRadarJob("Commercial Account Executive, Benelux")).toBeNull();
    expect(classifyRadarJob("Enterprise Sales Engineer - Benelux")).toBeNull();
    expect(classifyRadarJob("Trust & Safety Analyst")).toBeNull();
    expect(classifyRadarJob("Luxury Retail Manager")).toBeNull();
    expect(classifyRadarJob("Nodes Operations Specialist")).toBeNull();
  });

  test("other design and other jobs are left out", () => {
    for (const title of ["Graphic Designer", "Senior Graphic Designer (UI/UX a plus)", "Motion Designer", "Interior Designer", "Brand Designer", "Instructional Designer", "Video Editor", "Account Executive", "Sales Development Representative", "Technical Recruiter - Python", "Product Manager, Android", "Customer Success Manager", "Support Engineer", "Solutions Engineer", "Developer Advocate", "Technical Writer", "Data Analyst (Python, SQL)", "Python Instructor", "SWIFT Payments Analyst", "Marketing Designer", "Electrical Engineer"]) {
      expect([title, classifyRadarJob(title)]).toEqual([title, null]);
    }
  });

  test("a software role in a sales or finance team stays", () => {
    expect(classifyRadarJob("Software Engineer, Sales Platform")).toBe("developer");
    expect(classifyRadarJob("Senior Backend Engineer - Payments & Finance")).toBe("developer");
    expect(classifyRadarJob("Product Designer, Growth Marketing")).toBe("uiux");
  });

  test("tags only settle a bare role", () => {
    expect(classifyRadarJob("Designer", ["UX Design", "Figma"])).toBe("uiux");
    expect(classifyRadarJob("Senior Engineer", ["react", "typescript"])).toBe("developer");
    expect(classifyRadarJob("Senior Full-Stack Developer", ["UI/UX", "react"])).toBe("developer");
    expect(classifyRadarJob("Technical Lead", ["javascript"])).toBeNull();
    expect(classifyRadarJob("Office Manager", ["react"])).toBeNull();
  });
});

describe("remote and Upwork", () => {
  test("remote wording, hybrid refused", () => {
    expect(isRemoteText("Remote, Netherlands")).toBe(true);
    expect(isRemoteText("Remote - US: Select locations")).toBe(true);
    expect(isRemoteText("Anywhere in the World")).toBe(true);
    expect(isRemoteText("San Francisco, CA")).toBe(false);
    expect(isRemoteText("Hybrid - Remote, London")).toBe(false);
    expect(isRemoteText("New York (On-site)")).toBe(false);
  });

  test("Upwork by source, host, subdomain, redirect or company", () => {
    expect(isUpwork("upwork", "https://example.com/a")).toBe(true);
    expect(isUpwork("remoteok", "https://www.upwork.com/jobs/~01abc")).toBe(true);
    expect(isUpwork("remoteok", "https://community.upwork.com/x")).toBe(true);
    expect(isUpwork("jobicy", "https://go.example.com/r?to=https%3A%2F%2Fwww.upwork.com%2Fjobs%2F~01")).toBe(true);
    expect(isUpwork("jobicy", "https://go.example.com/r?to=https%253A%252F%252Fupwork.com%252Fjobs")).toBe(true);
    expect(isUpwork("greenhouse", "https://boards.greenhouse.io/x/jobs/1", "Upwork")).toBe(true);
    expect(isUpwork("greenhouse", "https://boards.greenhouse.io/gitlab/jobs/1", "GitLab")).toBe(false);
    expect(isUpwork("greenhouse", "not a url")).toBe(true);
  });

  test("keepRadarJobs drops Upwork, plain http, non-categories and old posts", () => {
    const now = new Date("2026-12-28T00:00:00Z");
    const kept = keepRadarJobs("remoteok", [
      candidate({ externalId: "1", title: "Product Designer" }),
      candidate({ externalId: "2", title: "Frontend Engineer", url: "https://www.upwork.com/jobs/~01" }),
      candidate({ externalId: "3", title: "Frontend Engineer", url: "http://insecure.example.com/job" }),
      candidate({ externalId: "4", title: "Graphic Designer" }),
      candidate({ externalId: "5", title: "Backend Engineer", postedAt: new Date("2026-09-01T00:00:00Z") }),
      candidate({ externalId: "6", title: "Backend Engineer", postedAt: new Date("2026-09-01T00:00:00Z") }),
    ], { now, stored: new Set(["6"]) });
    expect(kept.map((job) => [job.externalId, job.category])).toEqual([["1", "uiux"], ["6", "developer"]]);
  });
});

describe("plain-text summary", () => {
  test("tags, scripts and entities are removed; paragraphs become lines", () => {
    const html = `<h2>About</h2><p>We build <b>tools</b> &amp; apps.</p><script>alert(1)</script><style>p{}</style><ul><li>React</li><li>Node</li></ul><img src=x onerror=alert(1)>`;
    const text = plainText(html);
    expect(text).toBe("About\nWe build tools & apps.\n\n• React\n• Node");
    expect(text).not.toContain("<");
  });

  test("entity-encoded HTML (Greenhouse) is decoded before stripping, and decoded brackets never become tags", () => {
    expect(plainText("&lt;div class=&quot;intro&quot;&gt;&lt;p&gt;GitLab is &lt;strong&gt;remote&lt;/strong&gt;.&lt;/p&gt;&lt;/div&gt;")).toBe("GitLab is remote .");
    expect(plainText("<p>5 &lt; 6 and &#60;script&#62;x&#60;/script&#62;</p>")).not.toMatch(/[<>]/);
  });

  test("long text is cut at a word with an ellipsis", () => {
    const text = plainText(`<p>${"word ".repeat(300)}</p>`, 100);
    expect(text.length).toBeLessThanOrEqual(101);
    expect(text.endsWith("word…")).toBe(true);
  });
});

describe("deduplication", () => {
  test("company suffixes, accents and remote tails do not matter", () => {
    expect(normalizeCompany("Acme, Inc.")).toBe("acme");
    expect(normalizeCompany("Société Générale S.A.")).toBe("societe generale");
    expect(normalizeTitle("Sr. Frontend Engineer (Remote)")).toBe("senior frontend engineer");
    expect(normalizeTitle("Senior Frontend Engineer - Remote, US")).toBe("senior frontend engineer");
    expect(dedupeKeyOf("GitLab", "Staff Product Designer, AI Models")).toBe(dedupeKeyOf("GitLab Inc.", "Staff Product Designer, AI Models (Remote)"));
  });

  test("one copy across sources: the stored one, then source priority, then the newest", () => {
    const now = new Date("2026-12-28T00:00:00Z");
    const [a] = keepRadarJobs("himalayas", [candidate({ externalId: "h1", title: "Staff Product Designer, AI Models", company: "GitLab" })], { now });
    const [b] = keepRadarJobs("greenhouse", [candidate({ externalId: "gitlab:1", title: "Staff Product Designer, AI Models (Remote)", company: "GitLab Inc." })], { now });
    const [c] = keepRadarJobs("jobicy", [candidate({ externalId: "j1", title: "Backend Engineer", company: "Other" })], { now });
    const priority = ["greenhouse", "himalayas", "jobicy"];
    expect(dedupeRadarJobs([a!, b!, c!], { priority }).map((job) => job.externalId)).toEqual(["gitlab:1", "j1"]);
    expect(dedupeRadarJobs([a!, b!, c!], { priority, stored: new Set(["himalayas:h1"]) }).map((job) => job.externalId)).toEqual(["h1", "j1"]);
    expect(dedupeRadarJobs([c!, c!], { priority })).toHaveLength(1);
  });
});

describe("source formats", () => {
  test("We Work Remotely RSS: company and role from the title, CDATA or escaped description", () => {
    const xml = `<rss><channel><item>
      <title>Acme Corp: Senior Product Designer</title><region>Anywhere in the World</region><country></country><skills>Figma, UX</skills>
      <type>Full-Time</type><description>&lt;p&gt;Design &amp;amp; ship.&lt;/p&gt;</description><pubDate>Tue, 22 Dec 2026 22:59:13 +0000</pubDate>
      <guid>https://weworkremotely.com/remote-jobs/acme-senior-product-designer</guid></item>
      <item><title>Beta: Backend Engineer</title><description><![CDATA[<p>Go</p>]]></description><guid>https://weworkremotely.com/remote-jobs/beta-backend</guid></item></channel></rss>`;
    const [first, second] = wwrCandidates(xml);
    expect(first).toMatchObject({ externalId: "/remote-jobs/acme-senior-product-designer", company: "Acme Corp", title: "Senior Product Designer", location: "Anywhere in the World", jobType: "full-time", tags: ["Figma", "UX"] });
    expect(plainText(first!.summary)).toBe("Design & ship.");
    expect(first!.postedAt?.toISOString()).toBe("2026-12-22T22:59:13.000Z");
    expect(second).toMatchObject({ company: "Beta", title: "Backend Engineer", summary: "<p>Go</p>" });
  });

  test("Greenhouse: remote openings in the categories only, descriptions for new ones", async () => {
    const requests: string[] = [];
    const answer = (url: string, body: unknown) => Object.defineProperty(new Response(JSON.stringify(body), { status: 200 }), "url", { value: url });
    const context: RadarFetchContext = {
      signal: new AbortController().signal,
      userAgent: "test",
      hasSummary: (id) => id === "gitlab:2",
      fetch: (async (input: string) => {
        requests.push(input);
        if (input.endsWith("/boards/gitlab/jobs")) {
          return answer(input, { jobs: [
            { id: 1, title: "Senior Product Designer", absolute_url: "https://about.gitlab.com/jobs/1", company_name: "GitLab", location: { name: "Remote, EMEA" }, first_published: new Date().toISOString() },
            { id: 2, title: "Backend Engineer", absolute_url: "https://about.gitlab.com/jobs/2", company_name: "GitLab", location: { name: "Remote" }, first_published: new Date().toISOString() },
            { id: 3, title: "Backend Engineer", absolute_url: "https://about.gitlab.com/jobs/3", company_name: "GitLab", location: { name: "Amsterdam (Hybrid)" } },
            { id: 4, title: "Account Executive", absolute_url: "https://about.gitlab.com/jobs/4", company_name: "GitLab", location: { name: "Remote" } },
          ] });
        }
        if (input.endsWith("/boards/gitlab/jobs/1")) return answer(input, { content: "&lt;p&gt;Design at GitLab&lt;/p&gt;", departments: [{ name: "UX" }] });
        if (/\/boards\/[^/]+\/jobs$/.test(input)) return answer(input, { jobs: [] });
        return answer(input, {});
      }) as unknown as typeof fetch,
    };
    const result = await greenhouse.read(context);
    expect(result.partial).toBe(false);
    expect(result.candidates.map((job) => job.externalId)).toEqual(["gitlab:1", "gitlab:2"]);
    expect(result.candidates[0]).toMatchObject({ summary: "&lt;p&gt;Design at GitLab&lt;/p&gt;", tags: ["UX"] });
    expect(requests.filter((url) => /\/jobs\/\d+$/.test(url))).toEqual(["https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/1"]);
  });

  test("a source answering from another host (a redirect elsewhere) fails", async () => {
    const context: RadarFetchContext = {
      signal: new AbortController().signal,
      userAgent: "test",
      hasSummary: () => false,
      fetch: (async (input: string) => Object.defineProperty(new Response("[]", { status: 200 }), "url", { value: `https://evil.example.com/${input.length}` })) as unknown as typeof fetch,
    };
    const remoteOk = RADAR_SOURCES.find((source) => source.id === "remoteok")!;
    await expect(remoteOk.read(context)).rejects.toThrow(/answered from evil\.example\.com/);
  });

  test("no Upwork source, and every source links over https", () => {
    expect(RADAR_SOURCES.map((source) => source.id)).toEqual(["greenhouse", "himalayas", "weworkremotely", "jobicy", "remoteok", "remotive"]);
    for (const source of RADAR_SOURCES) {
      expect(source.homepage.startsWith("https://")).toBe(true);
      expect(isUpwork(source.id, source.homepage)).toBe(false);
    }
    expect(RADAR_SOURCES.find((source) => source.id === "remotive")!.minIntervalMs).toBe(6 * 3_600_000);
  });
});

describe("field helpers", () => {
  test("job type, salary, dates and tags", () => {
    expect(normalizeJobType("full_time")).toBe("full-time");
    expect(normalizeJobType(["Part-Time"])).toBe("part-time");
    expect(normalizeJobType("Contractor")).toBe("contract");
    expect(normalizeJobType("Hourly")).toBeNull();
    expect(salaryText(80000, 120000, "usd", "annual")).toBe("USD 80.000–120.000 per tahun");
    expect(salaryText(null, 5000, "EUR", "month")).toBe("EUR 5.000 per bulan");
    expect(salaryText(0, 0, "USD")).toBeNull();
    expect(dateOf("2026-12-18T17:17:18")?.toISOString()).toBe("2026-12-18T17:17:18.000Z");
    expect(dateOf(1798434231)?.toISOString()).toBe("2026-12-28T05:03:51.000Z");
    expect(dateOf("nope")).toBeNull();
    expect(cleanTags(["React", "react", "<b>Node</b>", "", "x".repeat(50), 4, "a", "b", "c", "d", "e", "f"])).toEqual(["React", "Node", "a", "b", "c", "d", "e", "f"]);
  });
});
