import type { NayaRadarCategory } from "@repo/shared";

// Job Radar: which openings a source lists are kept, and in which category. Pure functions (no I/O), so
// every rule here is unit-tested in radar-classify.test.ts. Matching is on whole words (`\b`), never on
// substrings: "ux" must not match "Benelux", "rust" must not match "Trust & Safety".

/** Escapes a phrase for a RegExp; spaces, "-" and "/" in it match any of the three (or nothing). */
function phrase(text: string): string {
  return text
    .split(/[\s/-]+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[\\s/-]*");
}

/** A whole-word, case-insensitive match of any of the phrases. "." and "+" may end a word (".net", "c++"). */
function words(list: readonly string[]): RegExp {
  return new RegExp(`(?<![\\w.])(?:${list.map(phrase).join("|")})(?![\\w+#])`, "i");
}

/** UI/UX design work. Product design leads and managers are product designers too. */
const UIUX = words([
  "ui/ux", "ux/ui", "ui ux", "ux ui", "product designer", "product design", "ux designer", "ui designer", "ux design", "ui design",
  "ux researcher", "ux research", "user researcher", "user experience", "user interface designer", "interaction designer",
  "interaction design", "design system", "design systems", "ux lead", "ux manager", "ux writer", "web designer", "app designer",
]);

/** Software development roles that say so on their own ("Frontend Lead", "Site Reliability Engineer"). */
const DEV_TITLES = words([
  "software engineer", "software engineering", "software developer", "software development engineer", "frontend", "front end", "backend",
  "back end", "full stack", "fullstack", "web developer", "web engineer", "mobile developer", "mobile engineer", "app developer", "ios", "android",
  "devops", "dev ops", "platform engineer", "site reliability", "sre", "infrastructure engineer", "cloud engineer", "data engineer",
  "machine learning engineer", "ml engineer", "ai engineer", "qa engineer", "test automation", "automation engineer", "sdet",
  "blockchain developer", "smart contract", "wordpress developer", "shopify developer", "programmer", "engineering manager",
]);

/** Languages and frameworks: they make a developer only next to a role word ("Senior React Engineer", not "Python Analyst"). */
const DEV_TECH = words([
  "react", "react native", "next.js", "nextjs", "vue", "vue.js", "nuxt", "angular", "svelte", "typescript", "javascript", "node", "node.js",
  "nodejs", "python", "django", "flask", "fastapi", "golang", "go", "rust", "ruby", "rails", "ruby on rails", "php", "laravel", "java", "kotlin",
  "scala", "swift", "flutter", "dart", "elixir", ".net", "c#", "c++", "solidity",
]);
const DEV_ROLE = words(["engineer", "engineering", "developer", "programmer", "architect", "dev", "sde", "lead"]);
/** For a title only the tags can settle: "Senior Engineer" yes, "Technical Lead" or "Systems Architect" no. */
const TAG_DEV_ROLE = words(["engineer", "developer", "programmer", "sde"]);

/**
 * Never kept, whatever else the title says: sales and account work (the "Benelux Account Executive" case),
 * support, recruiting, product and project management, writing, and engineering outside software.
 */
const NOT_ROLES = words([
  "account executive", "account manager", "account director", "business development", "sdr", "bdr", "benelux", "recruiter", "recruiting",
  "sourcer", "customer success", "customer support", "customer service", "support engineer", "support specialist", "technical support",
  "help desk", "service desk", "solutions consultant", "solutions engineer", "sales engineer", "presales", "pre-sales", "developer advocate",
  "developer relations", "devrel", "evangelist", "product manager", "product owner", "program manager", "project manager", "technical writer",
  "copywriter", "content writer", "paralegal", "counsel", "accountant", "accounting", "payroll", "teacher", "tutor", "instructor", "trainer",
  "nurse", "physician", "therapist", "driver", "warehouse", "electrical engineer", "mechanical engineer", "civil engineer", "hardware engineer",
  "rf engineer", "solution architect", "solutions architect", "professional services", "gtm",
]);

/**
 * Not kept either, unless the title clearly names a design or software role as well
 * ("Software Engineer, Sales Platform" stays; "Sales Representative" or "Marketing Designer" does not).
 */
const NOT_UNLESS_ROLE = words([
  "sales", "marketing", "growth marketer", "seo", "talent", "partnerships", "partner manager", "legal", "finance", "financial", "hr",
  "human resources", "people partner",
]);

/** Design that is not UI/UX. */
const NOT_UIUX = words([
  "graphic designer", "graphic design", "motion designer", "motion design", "motion graphics", "interior", "interior designer", "fashion",
  "industrial designer", "instructional designer", "learning designer", "game designer", "level designer", "brand designer", "packaging",
  "print designer", "video editor", "illustrator", "3d artist", "animator", "landscape", "architect designer", "jewelry", "textile",
]);

/**
 * Design disciplines that are not UI/UX. When one shares the role with a UI/UX word ("Brand & Product
 * Designer", "3D Product Designer", "Graphic & Web Designer"), the opening is not UI/UX. The check only reads
 * the role, so a team named after the role ("Product Designer, Growth Marketing") does not count.
 */
const OTHER_DESIGN_DISCIPLINE = words([
  "graphic", "graphics", "brand", "branding", "motion", "illustrator", "illustration", "illustrations", "3d", "marketing", "packaging",
]);

/** The role part of a title, before its team or place: "Product Designer, Growth Marketing" -> "Product Designer". */
const roleOf = (title: string) => title.split(/\s*(?:[,([|]|\s[-–—]\s)/)[0] ?? title;

/** A title that names a design role without saying which kind: then the tags decide. */
const DESIGN_ROLE = words(["designer", "researcher", "design lead", "design manager", "head of design"]);

const isDeveloperTitle = (text: string) => DEV_TITLES.test(text) || (DEV_TECH.test(text) && DEV_ROLE.test(text));
const isOtherDesign = (text: string) => NOT_UIUX.test(text) || OTHER_DESIGN_DISCIPLINE.test(roleOf(text));

/**
 * The category of an opening, or null when it is neither (or explicitly something else). The title decides;
 * tags only settle a title that names a bare role ("Designer", "Senior Engineer"), since a tag list often
 * carries every skill on the site (a full-stack post tagged "UI/UX" stays developer).
 */
export function classifyRadarJob(title: string, tags: readonly string[] = []): NayaRadarCategory | null {
  const name = title.replace(/\s+/g, " ").trim();
  if (!name || NOT_ROLES.test(name)) return null;
  const uiux = UIUX.test(name) && !isOtherDesign(name);
  const developer = isDeveloperTitle(name);
  const namesRole = (uiux && DESIGN_ROLE.test(name)) || (developer && DEV_ROLE.test(name));
  if (NOT_UNLESS_ROLE.test(name) && !namesRole) return null;
  if (UIUX.test(name)) return uiux ? "uiux" : null;
  if (NOT_UIUX.test(name)) return null;
  // "3D Designer", "Motion & Visual Designer": no UI/UX word, and a role the tags must not turn into one.
  // A software title stays a developer one ("Graphics Engineer (C++)").
  if (OTHER_DESIGN_DISCIPLINE.test(roleOf(name)) && !developer) return null;
  if (developer) return "developer";
  const tagText = tags.join(" · ");
  if (DESIGN_ROLE.test(name) && UIUX.test(tagText) && !NOT_UIUX.test(tagText)) return "uiux";
  if (TAG_DEV_ROLE.test(name) && (DEV_TITLES.test(tagText) || DEV_TECH.test(tagText))) return "developer";
  return null;
}

/** On-site or hybrid wording: such an opening is not remote, whatever else its location says. */
const NOT_REMOTE = /\b(hybrid|on[\s-]?site|in[\s-]?office|onsite)\b/i;
const REMOTE = /\b(remote|remotely|anywhere|worldwide|work from home|wfh|distributed|fully[\s-]?remote|remoto|remota|télétravail)\b/i;

/** Whether a location (or title) says remote and nothing on-site; for sources that list both. */
export function isRemoteText(...texts: (string | null | undefined)[]): boolean {
  const text = texts.filter(Boolean).join(" · ");
  return REMOTE.test(text) && !NOT_REMOTE.test(text);
}

/** On-site or hybrid wording anywhere, for sources that only list remote work but sometimes say otherwise. */
export function saysOnSite(...texts: (string | null | undefined)[]): boolean {
  return NOT_REMOTE.test(texts.filter(Boolean).join(" · "));
}

/**
 * Anything that leads to Upwork: the source, the company, or a link to upwork.com (a subdomain, or a
 * redirect that carries it in its query, encoded or not). The radar never shows Upwork.
 */
export function isUpwork(source: string, url: string, company = ""): boolean {
  if (/upwork/i.test(source) || /\bupwork\b/i.test(company)) return true;
  let text = url;
  // Undo up to three rounds of percent-encoding (redirect links nest them).
  for (let round = 0; round < 3; round++) {
    try {
      const decoded = decodeURIComponent(text);
      if (decoded === text) break;
      text = decoded;
    } catch {
      break;
    }
  }
  if (/upwork\.com|upwork\.co\b|\bupwork\b/i.test(text)) return true;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "upwork.com" || host.endsWith(".upwork.com");
  } catch {
    return true; // not a URL: never shown
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘",
  rdquo: "”", ldquo: "“", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", times: "×", laquo: "«", raquo: "»",
};

/** Decodes HTML character references (named, decimal, hex). Unknown names are left as they are. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

/**
 * The plain text of a source's HTML description, cut to `max` characters at a word: scripts, styles and
 * every tag removed, entities decoded (also HTML that arrives entity-encoded, as Greenhouse sends it),
 * paragraphs kept as line breaks, control characters dropped. The result is text, never markup, and the
 * page renders it as text.
 */
export function plainText(html: string | null | undefined, max = 600): string {
  if (!html) return "";
  let text = html;
  // Entity-encoded markup ("&lt;p&gt;"): decode once so the tags below can be removed.
  if (/&lt;\/?[a-z]/i.test(text)) text = decodeEntities(text);
  text = text
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<\/(p|div|ul|ol|h[1-6]|section|article|tr|blockquote)\s*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<[^>]*>/g, " ")
    .replace(/<[^>]*$/, " "); // an unclosed tag cut off at the end
  text = decodeEntities(text)
    .replace(/[<>]/g, " ") // whatever angle brackets the decoding brought back are text, never tags
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‍﻿]/g, "")
    .replace(/[ \t\f\r ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("\n"));
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** One line of plain text (a title, a company), at most `max` characters. */
export function plainLine(value: unknown, max = 200): string {
  if (typeof value !== "string") return "";
  return plainText(value, max).replace(/\s*\n+\s*/g, " ").trim();
}

const COMPANY_SUFFIXES = /\b(inc|incorporated|llc|l\.l\.c|ltd|limited|gmbh|ag|corp|corporation|co|company|plc|bv|b\.v|sa|s\.a|sas|srl|pty|pte|oy|ab|as|aps|kk|tbk|pt)\b\.?/g;

/** For deduplication: lower case, no accents or punctuation, no legal suffix ("Acme, Inc." = "acme"). */
export function normalizeCompany(company: string): string {
  return company
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}.\s]/gu, " ")
    .replace(COMPANY_SUFFIXES, " ")
    .replace(/[.\s]+/g, " ")
    .trim();
}

/** For deduplication: the title without a "(Remote)" / "- Remote, US" tail, accents or punctuation. */
export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[([{][^)\]}]*\b(remote|anywhere|worldwide|hybrid|contract|full[\s-]?time|part[\s-]?time)\b[^)\]}]*[)\]}]/g, " ")
    .replace(/\s[-–—|,]\s*(remote|anywhere|worldwide)\b.*$/g, " ")
    .replace(/\bsr\b\.?/g, "senior")
    .replace(/\bjr\b\.?/g, "junior")
    .replace(/[^\p{L}\p{N}+#\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const dedupeKeyOf = (company: string, title: string) => `${normalizeCompany(company)}|${normalizeTitle(title)}`;

/** The opening as a source adapter hands it over, before classification. */
export interface RadarCandidate {
  externalId: string;
  title: string;
  company: string;
  location: string | null;
  salary: string | null;
  jobType: string | null;
  tags: string[];
  url: string;
  summary: string | null;
  postedAt: Date | null;
}

/** A kept opening: classified and keyed for deduplication. */
export interface RadarJobInput extends RadarCandidate {
  source: string;
  category: NayaRadarCategory;
  dedupeKey: string;
}

/** A new opening posted longer ago than this is not taken in (one already stored stays while it is listed). */
export const RADAR_MAX_AGE_DAYS = 45;

/**
 * The openings worth keeping from one source's list: UI/UX or developer, with a usable https link, not
 * Upwork, and within the age limit unless already stored (`stored`: its external ids). Tags are cleaned
 * (8 at most). Remote is the adapter's business, since each source says it differently.
 */
export function keepRadarJobs(source: string, candidates: readonly RadarCandidate[], options: { now?: Date; maxAgeDays?: number; stored?: ReadonlySet<string> } = {}): RadarJobInput[] {
  const now = options.now ?? new Date();
  const oldest = now.getTime() - (options.maxAgeDays ?? RADAR_MAX_AGE_DAYS) * 86_400_000;
  const kept: RadarJobInput[] = [];
  for (const job of candidates) {
    const title = plainLine(job.title, 200);
    const company = plainLine(job.company, 120);
    if (!title || !company || !job.externalId) continue;
    let url: URL;
    try {
      url = new URL(job.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || isUpwork(source, job.url, company)) continue;
    if (job.postedAt && job.postedAt.getTime() < oldest && !options.stored?.has(job.externalId)) continue;
    const tags = cleanTags(job.tags);
    const category = classifyRadarJob(title, tags);
    if (!category) continue;
    kept.push({
      ...job,
      source,
      title,
      company,
      location: plainLine(job.location, 120) || null,
      salary: plainLine(job.salary, 80) || null,
      tags,
      url: url.toString(),
      summary: job.summary ? plainText(job.summary) || null : null,
      postedAt: job.postedAt && job.postedAt.getTime() <= now.getTime() + 86_400_000 ? job.postedAt : job.postedAt ? now : null,
      category,
      dedupeKey: dedupeKeyOf(company, title),
    });
  }
  return kept;
}

/** Up to 8 short, distinct tags, as plain text. */
export function cleanTags(tags: readonly unknown[] | null | undefined): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of tags ?? []) {
    const text = plainLine(tag, 40);
    if (!text || text.length > 32 || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    result.push(text);
    if (result.length === 8) break;
  }
  return result;
}

/**
 * One opening per (company, title) across every source of a run. The one already stored wins (so a stored
 * row is not swapped for its twin every sync), then the source listed first in `priority`, then the
 * newest post.
 */
export function dedupeRadarJobs(jobs: readonly RadarJobInput[], options: { priority: readonly string[]; stored?: ReadonlySet<string> }): RadarJobInput[] {
  const rank = (job: RadarJobInput) => {
    const at = options.priority.indexOf(job.source);
    return at === -1 ? options.priority.length : at;
  };
  const isStored = (job: RadarJobInput) => options.stored?.has(`${job.source}:${job.externalId}`) ?? false;
  const best = new Map<string, RadarJobInput>();
  const seenIds = new Set<string>();
  for (const job of jobs) {
    const id = `${job.source}:${job.externalId}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const current = best.get(job.dedupeKey);
    if (!current) {
      best.set(job.dedupeKey, job);
      continue;
    }
    const better =
      isStored(job) !== isStored(current)
        ? isStored(job)
        : rank(job) !== rank(current)
          ? rank(job) < rank(current)
          : (job.postedAt?.getTime() ?? 0) > (current.postedAt?.getTime() ?? 0);
    if (better) best.set(job.dedupeKey, job);
  }
  return [...best.values()];
}

/** "full_time", "Full Time", ["Full-Time"] -> "full-time"; null for anything else. */
export function normalizeJobType(value: unknown): string | null {
  const text = (Array.isArray(value) ? value.join(" ") : typeof value === "string" ? value : "").toLowerCase();
  if (!text) return null;
  if (/full[\s_-]?time|permanent/.test(text)) return "full-time";
  if (/part[\s_-]?time/.test(text)) return "part-time";
  if (/intern/.test(text)) return "internship";
  if (/freelance/.test(text)) return "freelance";
  if (/contract|contractor/.test(text)) return "contract";
  if (/temporary|temp\b/.test(text)) return "temporary";
  return null;
}

const PERIOD_LABEL: Record<string, string> = { year: "per tahun", annual: "per tahun", yearly: "per tahun", month: "per bulan", monthly: "per bulan", week: "per minggu", day: "per hari", hour: "per jam", hourly: "per jam" };

/** "USD 80.000–120.000 per tahun" from a range; null without a positive number. */
export function salaryText(min: unknown, max: unknown, currency: unknown, period?: unknown): string | null {
  const low = typeof min === "number" && min > 0 ? min : typeof min === "string" && Number(min) > 0 ? Number(min) : null;
  const high = typeof max === "number" && max > 0 ? max : typeof max === "string" && Number(max) > 0 ? Number(max) : null;
  if (low === null && high === null) return null;
  const money = (value: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(value));
  const code = typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency.trim()) ? currency.trim().toUpperCase() : "USD";
  const range = low !== null && high !== null && high !== low ? `${money(low)}–${money(high)}` : money((low ?? high)!);
  const per = typeof period === "string" ? PERIOD_LABEL[period.toLowerCase()] : undefined;
  return `${code} ${range}${per ? ` ${per}` : ""}`;
}

/** A Date from an ISO string, epoch seconds or milliseconds; null for anything unreadable. */
export function dateOf(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const date = new Date(value < 1e12 ? value * 1000 : value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (/^\d+$/.test(text)) return dateOf(Number(text));
  // "2026-12-18T17:17:18" without a zone (Remotive) is UTC.
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text) ? `${text}Z` : text;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}
