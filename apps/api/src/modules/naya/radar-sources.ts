import {
  RADAR_MAX_AGE_DAYS,
  classifyRadarJob,
  dateOf,
  decodeEntities,
  isRemoteText,
  normalizeJobType,
  saysOnSite,
  salaryText,
  type RadarCandidate,
} from "./radar-classify.js";

// Job Radar sources: free public job APIs and feeds that need no key and answer a plain server-side GET
// (checked live before being listed here; one that went 404, empty or behind a bot challenge was left
// out). Upwork is never a source. Each adapter only reads and maps its own format; radar-classify.ts
// decides what is kept and radar-sync.ts stores it. The URLs are constants, so no user input ever
// reaches a request.

export interface RadarFetchContext {
  fetch: typeof fetch;
  signal: AbortSignal;
  userAgent: string;
  /** Whether this opening is already stored with a summary (Greenhouse then skips its detail request). */
  hasSummary: (externalId: string) => boolean;
}

/** `partial`: some of the source's requests failed, so what it did not list may still be open. */
export interface RadarSourceResult {
  candidates: RadarCandidate[];
  partial: boolean;
}

export interface RadarSource {
  id: string;
  label: string;
  /** Where the openings link back to (the source's terms ask to name it and link to it). */
  homepage: string;
  /** Hosts the source may answer from (after redirects). */
  hosts: readonly string[];
  /** The whole read, every request included. */
  timeoutMs: number;
  /** Never fetched again sooner than this, whoever asks. */
  minIntervalMs: number;
  read(context: RadarFetchContext): Promise<RadarSourceResult>;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Bigger answers are refused (the largest feed listed here is about 3 MB). */
const MAX_BYTES = 8 * 1024 * 1024;

export const DEFAULT_RADAR_USER_AGENT = "NayaJobRadar/1.0 (server-side job feed reader; low frequency)";

/** A GET that must answer 200 from one of the source's hosts, within the source's time. */
async function getText(context: RadarFetchContext, source: Pick<RadarSource, "hosts">, url: string, accept = "application/json"): Promise<string> {
  const response = await context.fetch(url, {
    headers: { accept, "user-agent": context.userAgent },
    redirect: "follow",
    signal: context.signal,
  });
  const finalHost = (() => {
    try {
      return new URL(response.url || url).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (!source.hosts.some((host) => finalHost === host || finalHost.endsWith(`.${host}`))) throw new Error(`answered from ${finalHost || "an unknown host"}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error("answer too large");
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new Error("answer too large");
  return text;
}

async function getJson<T>(context: RadarFetchContext, source: Pick<RadarSource, "hosts">, url: string): Promise<T> {
  const text = await getText(context, source, url);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("answer is not JSON (a bot challenge page?)");
  }
}

/** Runs `work` over `items`, at most `limit` at a time; each result or error in order. */
async function pool<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const runner = async () => {
    while (next < items.length) {
      const at = next++;
      try {
        results[at] = { status: "fulfilled", value: await work(items[at]!) };
      } catch (reason) {
        results[at] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runner));
  return results;
}

const str = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(str).filter(Boolean) : typeof value === "string" && value ? value.split(",").map((part) => part.trim()).filter(Boolean) : []);

/** "Spain" or "Brazil, Chile, Mexico +38", from a list of countries. */
function places(value: unknown): string | null {
  const names = list(value);
  if (!names.length) return null;
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

/* ---------- Greenhouse: companies' own job boards (boards-api, public) ---------- */

/**
 * Boards that were live with remote openings when checked (2026-12-28). A board that moved to another
 * ATS answers 404; such boards were left out (hashicorp, supabase, posthog, sourcegraph, hubspot, zapier,
 * plaid, retool, miro, loom, ...), and so were live boards without a remote opening.
 */
export const GREENHOUSE_BOARDS = [
  "gitlab", "datadog", "stripe", "dropbox", "reddit", "pinterest", "coinbase", "twilio", "grafanalabs", "canonical", "mozilla", "tailscale",
  "samsara", "affirm", "databricks", "fivetran", "launchdarkly", "okta", "gusto", "airtable", "asana", "vercel", "algolia", "intercom",
  "airbnb", "discord", "braze", "typeform", "wikimedia",
] as const;
/** Detail requests (the description) per sync, for openings not stored with one yet; the rest come next time. */
const GREENHOUSE_DETAILS_PER_RUN = 40;

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  company_name?: string;
  location?: { name?: string };
  first_published?: string;
  updated_at?: string;
  content?: string;
  departments?: { name?: string }[];
}

export const greenhouse: RadarSource = {
  id: "greenhouse",
  label: "Greenhouse",
  homepage: "https://www.greenhouse.com",
  hosts: ["boards-api.greenhouse.io"],
  timeoutMs: 40_000,
  minIntervalMs: 5 * MINUTE,
  async read(context) {
    const boards = await pool(GREENHOUSE_BOARDS, 6, async (board) => {
      const data = await getJson<{ jobs?: GreenhouseJob[] }>(context, this, `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`);
      return (data.jobs ?? []).map((job) => ({ board, job }));
    });
    const partial = boards.some((result) => result.status === "rejected");
    const listed = boards.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
    // A board lists every office; only remote openings in the two categories go further.
    const wanted = listed.filter(({ job }) => job.title && job.absolute_url && isRemoteText(job.location?.name, job.title) && classifyRadarJob(job.title));
    const candidates = wanted.map(({ board, job }): RadarCandidate => ({
      externalId: `${board}:${job.id}`,
      title: job.title,
      company: job.company_name || board,
      location: job.location?.name ?? null,
      salary: null,
      jobType: null,
      tags: [],
      url: job.absolute_url,
      summary: null,
      postedAt: dateOf(job.first_published) ?? dateOf(job.updated_at),
    }));
    // The list has no description: read it for the openings not stored with one yet (and recent enough to be
    // taken in), a few per run.
    const oldest = Date.now() - RADAR_MAX_AGE_DAYS * 86_400_000;
    const missing = candidates
      .filter((job) => !context.hasSummary(job.externalId) && (!job.postedAt || job.postedAt.getTime() >= oldest))
      .slice(0, GREENHOUSE_DETAILS_PER_RUN);
    await pool(missing, 4, async (job) => {
      const [board, id] = job.externalId.split(":");
      const detail = await getJson<GreenhouseJob>(context, this, `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`);
      job.summary = detail.content ?? null;
      job.tags = (detail.departments ?? []).map((department) => department.name ?? "").filter(Boolean);
    });
    return { candidates, partial };
  },
};

/* ---------- Ashby: companies' own job boards (public Job Postings API) ---------- */

/**
 * Boards that were live with remote UI/UX or developer openings when checked (2026-12-28). The API sends no
 * company name, so each board carries its own. Left out: boards that answered 404 (moved to another ATS:
 * retool, raycast, deel, hashicorp, figma, tailscale, ...), live boards without such an opening, and boards
 * whose answer is bigger than MAX_BYTES (openai about 15 MB, airwallex about 9 MB).
 */
export const ASHBY_BOARDS = [
  { board: "ramp", company: "Ramp" }, { board: "temporal", company: "Temporal" }, { board: "notion", company: "Notion" },
  { board: "sentry", company: "Sentry" }, { board: "elevenlabs", company: "ElevenLabs" }, { board: "zip", company: "Zip" },
  { board: "render", company: "Render" }, { board: "cohere", company: "Cohere" }, { board: "supabase", company: "Supabase" },
  { board: "perplexity", company: "Perplexity" }, { board: "kraken.com", company: "Kraken" }, { board: "clickup", company: "ClickUp" },
  { board: "1password", company: "1Password" }, { board: "linear", company: "Linear" }, { board: "replit", company: "Replit" },
  { board: "docker", company: "Docker" }, { board: "resend", company: "Resend" }, { board: "webflow", company: "Webflow" },
  { board: "snyk", company: "Snyk" }, { board: "sanity", company: "Sanity" }, { board: "attio", company: "Attio" },
  { board: "airbyte", company: "Airbyte" },
] as const;

interface AshbyJob {
  id?: string;
  title?: string;
  department?: string | null;
  team?: string | null;
  employmentType?: string | null;
  location?: string | null;
  secondaryLocations?: { location?: string | null }[];
  publishedAt?: string;
  isListed?: boolean;
  isRemote?: boolean | null;
  workplaceType?: string | null;
  jobUrl?: string;
  descriptionHtml?: string | null;
  shouldDisplayCompensationOnJobPostings?: boolean;
  compensation?: { compensationTierSummary?: string | null; scrapeableCompensationSalarySummary?: string | null } | null;
}

/**
 * Remote only: `workplaceType` "Remote", or no workplace type with `isRemote`. "Hybrid" and "OnSite" are
 * refused even when `isRemote` is set (Ashby sets it on some hybrid openings), and so is a location or a
 * title that says hybrid or on-site.
 */
export function isAshbyRemote(job: Pick<AshbyJob, "workplaceType" | "isRemote" | "location" | "title">): boolean {
  const workplace = (job.workplaceType ?? "").trim().toLowerCase();
  const remote = workplace === "remote" || (workplace === "" && job.isRemote === true);
  return remote && !saysOnSite(job.title, job.location);
}

/** The remote openings of one Ashby board, as candidates (the category is keepRadarJobs' business). */
export function ashbyCandidates(board: string, company: string, data: { jobs?: AshbyJob[] }): RadarCandidate[] {
  return (data.jobs ?? [])
    .filter((job) => job.isListed !== false && job.id && job.title && job.jobUrl && isAshbyRemote(job))
    .map((job): RadarCandidate => {
      const where = places([job.location ?? "", ...(job.secondaryLocations ?? []).map((item) => item.location ?? "")]);
      const pay = job.shouldDisplayCompensationOnJobPostings === false ? null : job.compensation?.scrapeableCompensationSalarySummary || job.compensation?.compensationTierSummary || null;
      return {
        externalId: `${board}:${job.id}`,
        title: job.title!,
        company,
        location: !where ? "Remote" : isRemoteText(where) ? where : `Remote · ${where}`,
        salary: pay,
        jobType: normalizeJobType(job.employmentType),
        tags: [job.department ?? "", job.team ?? ""].filter((tag, at, all) => tag && all.indexOf(tag) === at),
        url: job.jobUrl!,
        summary: job.descriptionHtml || null,
        postedAt: dateOf(job.publishedAt),
      };
    });
}

export const ashby: RadarSource = {
  id: "ashby",
  label: "Ashby",
  homepage: "https://www.ashbyhq.com",
  hosts: ["api.ashbyhq.com"],
  timeoutMs: 60_000,
  // Each board answers with every description (about 3 MB for the bigger ones), so not more often than this.
  minIntervalMs: 15 * MINUTE,
  async read(context) {
    const boards = await pool(ASHBY_BOARDS, 6, async ({ board, company }) =>
      ashbyCandidates(board, company, await getJson<{ jobs?: AshbyJob[] }>(context, this, `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`)),
    );
    return {
      candidates: boards.flatMap((result) => (result.status === "fulfilled" ? result.value : [])),
      partial: boards.some((result) => result.status === "rejected"),
    };
  },
};

/* ---------- Himalayas: remote job board, public search API ---------- */

/** One search per role family; each answers the 20 newest. */
const HIMALAYAS_QUERIES = ["product designer", "ux designer", "ui designer", "ux researcher", "frontend engineer", "backend engineer", "full stack developer", "mobile developer"];

interface HimalayasJob {
  title?: string;
  companyName?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  locationRestrictions?: string[];
  categories?: string[];
  description?: string;
  excerpt?: string;
  pubDate?: number;
  applicationLink?: string;
  guid?: string;
}

export const himalayas: RadarSource = {
  id: "himalayas",
  label: "Himalayas",
  homepage: "https://himalayas.app",
  hosts: ["himalayas.app"],
  timeoutMs: 25_000,
  minIntervalMs: 5 * MINUTE,
  async read(context) {
    const results = await pool(HIMALAYAS_QUERIES, 3, (query) =>
      getJson<{ jobs?: HimalayasJob[] }>(context, this, `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(query)}&sort=recent`),
    );
    const candidates = results.flatMap((result) => (result.status === "fulfilled" ? result.value.jobs ?? [] : [])).map((job): RadarCandidate => {
      const url = job.guid || job.applicationLink || "";
      return {
        externalId: url.replace(/^https:\/\/himalayas\.app/, "").replace(/\?.*$/, ""),
        title: job.title ?? "",
        company: job.companyName ?? "",
        location: places(job.locationRestrictions) ?? "Worldwide",
        salary: salaryText(job.minSalary, job.maxSalary, job.currency, job.salaryPeriod),
        jobType: normalizeJobType(job.employmentType),
        tags: (job.categories ?? []).map((category) => category.replace(/-/g, " ")),
        url,
        summary: job.description || job.excerpt || null,
        postedAt: dateOf(job.pubDate),
      };
    });
    return { candidates, partial: results.some((result) => result.status === "rejected") };
  },
};

/* ---------- Jobicy: remote job board, public API ---------- */

const JOBICY_INDUSTRIES = ["design-multimedia", "dev"];

interface JobicyJob {
  id?: number;
  url?: string;
  jobTitle?: string;
  companyName?: string;
  jobIndustry?: string[];
  jobType?: string[];
  jobGeo?: string;
  jobExcerpt?: string;
  jobDescription?: string;
  pubDate?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryPeriod?: string;
}

export const jobicy: RadarSource = {
  id: "jobicy",
  label: "Jobicy",
  homepage: "https://jobicy.com",
  hosts: ["jobicy.com"],
  timeoutMs: 20_000,
  minIntervalMs: 5 * MINUTE,
  async read(context) {
    const results = await pool(JOBICY_INDUSTRIES, 2, (industry) =>
      getJson<{ jobs?: JobicyJob[] }>(context, this, `https://jobicy.com/api/v2/remote-jobs?count=50&industry=${industry}`),
    );
    const candidates = results.flatMap((result) => (result.status === "fulfilled" ? result.value.jobs ?? [] : [])).map((job): RadarCandidate => ({
      externalId: str(job.id),
      title: decodeEntities(job.jobTitle ?? ""),
      company: decodeEntities(job.companyName ?? ""),
      location: job.jobGeo ? decodeEntities(job.jobGeo).replace(/\s*,\s*/g, ", ") : null,
      salary: salaryText(job.salaryMin, job.salaryMax, job.salaryCurrency, job.salaryPeriod),
      jobType: normalizeJobType(job.jobType),
      tags: (job.jobIndustry ?? []).map(decodeEntities),
      url: job.url ?? "",
      summary: job.jobDescription || job.jobExcerpt || null,
      postedAt: dateOf(job.pubDate),
    }));
    return { candidates, partial: results.some((result) => result.status === "rejected") };
  },
};

/* ---------- Remotive: remote job board, public API (asks for at most four reads a day) ---------- */

interface RemotiveJob {
  id?: number;
  url?: string;
  title?: string;
  company_name?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

export const remotive: RadarSource = {
  id: "remotive",
  label: "Remotive",
  homepage: "https://remotive.com",
  hosts: ["remotive.com"],
  timeoutMs: 20_000,
  // "Max. 4 times a day", per the API's own notice.
  minIntervalMs: 6 * HOUR,
  async read(context) {
    // The category filter is ignored by the free API (one list for every category), so one request.
    const data = await getJson<{ jobs?: RemotiveJob[] }>(context, this, "https://remotive.com/api/remote-jobs");
    const candidates = (data.jobs ?? []).map((job): RadarCandidate => ({
      externalId: str(job.id),
      title: job.title ?? "",
      company: job.company_name ?? "",
      location: job.candidate_required_location || "Worldwide",
      salary: job.salary || null,
      jobType: normalizeJobType(job.job_type),
      tags: job.tags ?? [],
      url: job.url ?? "",
      summary: job.description ?? null,
      postedAt: dateOf(job.publication_date),
    }));
    return { candidates, partial: false };
  },
};

/* ---------- We Work Remotely: category RSS feeds ---------- */

const WWR_FEEDS = ["remote-design-jobs", "remote-front-end-programming-jobs", "remote-back-end-programming-jobs", "remote-full-stack-programming-jobs"];

/** The text of the first `<tag>` in an RSS item (CDATA or escaped), or "". */
function rssField(item: string, tag: string): string {
  const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  if (!match) return "";
  const raw = match[1]!.trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
  return cdata ? cdata[1]! : decodeEntities(raw);
}

/** RSS items of a We Work Remotely feed; a title reads "Company: Role". */
export function wwrCandidates(xml: string): RadarCandidate[] {
  const items = xml.split(/<item>/i).slice(1).map((part) => part.split(/<\/item>/i)[0]!);
  return items.map((item): RadarCandidate => {
    const heading = rssField(item, "title");
    const split = heading.indexOf(": ");
    const company = split > 0 ? heading.slice(0, split) : "";
    const title = split > 0 ? heading.slice(split + 2) : heading;
    const guid = rssField(item, "guid") || rssField(item, "link");
    const region = rssField(item, "region");
    const country = rssField(item, "country");
    return {
      externalId: guid.replace(/^https:\/\/weworkremotely\.com/, "").replace(/\?.*$/, ""),
      title,
      company,
      location: [region, country].filter(Boolean).join(" · ") || "Anywhere in the World",
      salary: null,
      jobType: normalizeJobType(rssField(item, "type")),
      tags: list(rssField(item, "skills")),
      url: guid,
      summary: rssField(item, "description") || null,
      postedAt: dateOf(rssField(item, "pubDate")),
    };
  });
}

export const weWorkRemotely: RadarSource = {
  id: "weworkremotely",
  label: "We Work Remotely",
  homepage: "https://weworkremotely.com",
  hosts: ["weworkremotely.com"],
  timeoutMs: 25_000,
  minIntervalMs: 5 * MINUTE,
  async read(context) {
    const results = await pool(WWR_FEEDS, 2, async (feed) => wwrCandidates(await getText(context, this, `https://weworkremotely.com/categories/${feed}.rss`, "application/rss+xml")));
    // A title such as "Video Editor (Remote, Overseas)" is fine; "(Hybrid)" is not remote.
    const candidates = results.flatMap((result) => (result.status === "fulfilled" ? result.value : [])).filter((job) => !saysOnSite(job.title));
    return { candidates, partial: results.some((result) => result.status === "rejected") };
  },
};

/* ---------- Dribbble: design job board, public RSS feed ---------- */

const DRIBBBLE_HIRING = " is hiring for a position of ";
/** Remote wording in the place; "anywhere" and "worldwide" count there, never inside a role. */
const DRIBBBLE_REMOTE_PLACE = /\b(remote|remotely|anywhere|worldwide|work from home|wfh)\b/i;

/**
 * "Acme is hiring for a position of Senior Product Designer, Remote EU in Europe" -> company, role, place.
 * The place follows the last " in "; some items end with "anywhere" instead.
 */
export function dribbbleHeading(heading: string): { company: string; role: string; place: string } {
  const text = heading.replace(/\s+/g, " ").trim();
  const at = text.indexOf(DRIBBBLE_HIRING);
  if (at <= 0) return { company: "", role: text, place: "" };
  const rest = text.slice(at + DRIBBBLE_HIRING.length);
  const lastIn = rest.lastIndexOf(" in ");
  if (lastIn > 0) return { company: text.slice(0, at), role: rest.slice(0, lastIn), place: rest.slice(lastIn + 4) };
  const tail = rest.match(/^(.+?)\s+(anywhere|worldwide|remote)$/i);
  return { company: text.slice(0, at), role: tail ? tail[1]! : rest, place: tail ? tail[2]! : "" };
}

/**
 * The remote openings of the Dribbble jobs feed. Only an opening that says remote (in its place, or in its
 * role as "Product Designer, Remote EU") is kept; a city alone, hybrid or on-site is not. The category is
 * left to classifyRadarJob, which refuses graphic, brand, motion and other non-UI/UX design.
 */
export function dribbbleCandidates(xml: string): RadarCandidate[] {
  const items = xml.split(/<item>/i).slice(1).map((part) => part.split(/<\/item>/i)[0]!);
  const candidates: RadarCandidate[] = [];
  for (const item of items) {
    const { company: lead, role, place } = dribbbleHeading(rssField(item, "title"));
    const remote = (DRIBBBLE_REMOTE_PLACE.test(place) || /\bremote\b/i.test(role)) && !saysOnSite(role, place);
    if (!remote) continue;
    const link = rssField(item, "link") || rssField(item, "guid");
    const path = (() => {
      try {
        const url = new URL(link);
        return url.hostname.endsWith("dribbble.com") ? url.pathname : "";
      } catch {
        return "";
      }
    })();
    const id = path.match(/^\/jobs\/(\d+)/)?.[1];
    if (!id) continue;
    candidates.push({
      externalId: id,
      title: role,
      company: rssField(item, "dc:creator") || lead,
      location: place || "Remote",
      salary: null,
      jobType: normalizeJobType(role),
      tags: [],
      url: `https://dribbble.com${path}`,
      summary: rssField(item, "description") || null,
      postedAt: dateOf(rssField(item, "pubDate")),
    });
  }
  return candidates;
}

export const dribbble: RadarSource = {
  id: "dribbble",
  label: "Dribbble",
  homepage: "https://dribbble.com/jobs",
  hosts: ["dribbble.com"],
  timeoutMs: 20_000,
  minIntervalMs: 30 * MINUTE,
  async read(context) {
    return { candidates: dribbbleCandidates(await getText(context, this, "https://dribbble.com/jobs.rss", "application/rss+xml")), partial: false };
  },
};

/* ---------- Remote OK: remote job board, public API (asks to be named and linked) ---------- */

interface RemoteOkJob {
  id?: string | number;
  epoch?: number;
  date?: string;
  company?: string;
  position?: string;
  tags?: string[];
  description?: string;
  location?: string;
  salary_min?: number;
  salary_max?: number;
  url?: string;
  legal?: string;
}

export const remoteOk: RadarSource = {
  id: "remoteok",
  label: "Remote OK",
  homepage: "https://remoteok.com",
  hosts: ["remoteok.com"],
  timeoutMs: 20_000,
  minIntervalMs: 15 * MINUTE,
  async read(context) {
    const data = await getJson<RemoteOkJob[]>(context, this, "https://remoteok.com/api");
    // The first entry is the terms notice, not an opening.
    const candidates = (Array.isArray(data) ? data : []).filter((job) => !job.legal && job.position).map((job): RadarCandidate => ({
      externalId: str(job.id),
      title: job.position ?? "",
      company: job.company ?? "",
      location: job.location || "Worldwide",
      salary: salaryText(job.salary_min, job.salary_max, "USD", "year"),
      jobType: null,
      tags: job.tags ?? [],
      url: job.url ?? "",
      summary: job.description ?? null,
      postedAt: dateOf(job.date) ?? dateOf(job.epoch),
    })).filter((job) => !saysOnSite(job.title, job.location));
    return { candidates, partial: false };
  },
};

/**
 * The sources in use, in order of preference: when two list the same opening (same company and title),
 * the first one's copy is kept. A company's own board comes first.
 *
 * Checked and left out (2026-12-28): Arbeitnow (no UI/UX and three developer openings that were remote,
 * and its terms ask commercial users for a monthly fee), Upwork and paid aggregators (never). Indeed (its
 * Publisher API is closed and rss.indeed.com answers 403) and LinkedIn (partner-only API): reading them would
 * mean scraping against their terms. Glints, JobStreet and Kalibrr have no public API. Adzuna, Jooble and
 * Findwork need a key (Adzuna's free key is for evaluation only). Too few remote openings or the same ones
 * again: Lever boards, Working Nomads, Landing.jobs, VueJobs, RemoteFirstJobs, Jobspresso, NoDesk. The Muse,
 * Coroflot and Krop no longer answer. Not added for now: 4dayweek.io, HN "Who is hiring" and Get on Board.
 */
export const RADAR_SOURCES: readonly RadarSource[] = [greenhouse, ashby, himalayas, weWorkRemotely, jobicy, dribbble, remoteOk, remotive];
