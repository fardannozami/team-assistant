import { assertPublicHost } from "./net.js";

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;
/** Bytes read from a response; the rest of a larger page is dropped. */
const MAX_BYTES = 2_000_000;
const USER_AGENT = "Mozilla/5.0 (compatible; TeamAssistantBot/1.0)";

export type ScrapedPage = {
  url: string;
  title: string;
  description: string;
  text: string;
  links: { text: string; url: string }[];
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function clean(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? decodeEntities(match[2] ?? match[3] ?? match[4] ?? "") : "";
}

/** Readable text, title, description and links of an HTML page; no DOM, just enough for an LLM. */
export function extractPage(html: string, baseUrl: string): ScrapedPage {
  const title = clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const meta = [...html.matchAll(/<meta\b[^>]*>/gi)]
    .map(([tag]) => tag)
    .find((tag) => /\b(name|property)\s*=\s*["']?(og:)?description["']?/i.test(tag));
  const description = meta ? attr(meta, "content").trim() : "";

  const body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ");

  const links: ScrapedPage["links"] = [];
  const seen = new Set<string>();
  for (const [, tag, inner] of body.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi)) {
    const href = attr(tag!, "href");
    if (!href || href.startsWith("#") || /^(javascript|mailto|tel):/i.test(href)) continue;
    let url: string;
    try {
      url = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    links.push({ text: clean(inner!), url });
  }

  const text = decodeEntities(
    body
      .replace(/<(br|hr)\b[^>]*>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/?(p|div|section|article|header|footer|main|nav|aside|h[1-6]|ul|ol|li|tr|table|blockquote|pre|form)\b[^>]*>/gi, "\n")
      .replace(/<(td|th)\b[^>]*>/gi, " | ")
      .replace(/<[^>]*>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v ]+/g, " ").trim())
    .filter((line) => line && line !== "-" && line !== "|")
    .join("\n");

  return { url: baseUrl, title, description, text, links };
}

async function readCapped(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const charset = response.headers.get("content-type")?.match(/charset=([^;]+)/i)?.[1]?.trim();
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset || "utf-8");
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  return decoder.decode(Buffer.concat(chunks).subarray(0, MAX_BYTES));
}

/** Throws unless `input` is an http(s) URL without credentials. */
export function parseScrapeUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    throw new Error("URL tidak valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Hanya URL http atau https.");
  if (url.username || url.password) throw new Error("URL tidak boleh berisi kredensial.");
  return url;
}

/**
 * Fetches a public web page and extracts its readable content. Every hop of a redirect is
 * checked against the SSRF guard, since a public host could bounce us to an internal one.
 */
export async function scrapePage(input: string): Promise<ScrapedPage> {
  let url = parseScrapeUrl(input);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; ; hop++) {
    await assertPublicHost(url.hostname);
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5" },
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      await response.body?.cancel().catch(() => {});
      if (hop >= MAX_REDIRECTS) throw new Error("Terlalu banyak redirect.");
      url = parseScrapeUrl(new URL(response.headers.get("location")!, url).toString());
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Halaman membalas HTTP ${response.status}.`);
    }
    const type = response.headers.get("content-type") ?? "";
    if (type && !/text\/|html|xml|json/i.test(type)) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Bukan halaman teks (${type.split(";")[0]}).`);
    }
    const body = await readCapped(response);
    if (/html|xml/i.test(type) || /^\s*</.test(body)) return extractPage(body, url.toString());
    return { url: url.toString(), title: "", description: "", text: body.trim(), links: [] };
  }
}
