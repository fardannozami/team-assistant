/**
 * Web search for the AI through Tavily: the request it sends and the errors the model sees.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { searchConfigured, searchWeb } from "./lib/search.js";

const realFetch = globalThis.fetch;
const realKey = process.env.TAVILY_API_KEY;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.TAVILY_API_KEY;
  else process.env.TAVILY_API_KEY = realKey;
});

function mockFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return calls;
}

describe("searchWeb", () => {
  test("no key: not configured, and refuses", async () => {
    delete process.env.TAVILY_API_KEY;
    expect(searchConfigured()).toBe(false);
    await expect(searchWeb("kopi")).rejects.toThrow("TAVILY_API_KEY");
  });

  test("sends the query with the key and maps results", async () => {
    process.env.TAVILY_API_KEY = "tvly-test-key";
    const calls = mockFetch(200, {
      answer: " Jawaban ",
      results: [{ title: "A", url: "https://a.example", content: "isi" }, { title: "tanpa url" }],
    });
    const found = await searchWeb("berita AI", { topic: "news", days: 3, maxResults: 2 });
    expect(found).toEqual({ answer: "Jawaban", results: [{ title: "A", url: "https://a.example", content: "isi" }] });
    const sent = JSON.parse(String(calls[0]!.init.body));
    expect(sent).toMatchObject({ query: "berita AI", topic: "news", days: 3, max_results: 2 });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tvly-test-key");
  });

  test("errors carry the status, never the key", async () => {
    process.env.TAVILY_API_KEY = "tvly-test-key";
    mockFetch(401, { detail: "bad key tvly-test-key" });
    await expect(searchWeb("x")).rejects.toThrow("tidak valid");
    mockFetch(432, {});
    await expect(searchWeb("x")).rejects.toThrow("Kuota");
    mockFetch(500, {});
    await expect(searchWeb("x")).rejects.toThrow("HTTP 500");
  });
});

describe("who may use the web tools", () => {
  test("Owner, Admin and PM; not an employee", async () => {
    const { mayUseWeb } = await import("./modules/ai/tools/web.js");
    expect(mayUseWeb("Owner")).toBe(true);
    expect(mayUseWeb("Admin")).toBe(true);
    expect(mayUseWeb("PM")).toBe(true);
    expect(mayUseWeb("Employee")).toBe(false);
    expect(mayUseWeb(null)).toBe(false);
  });
});
