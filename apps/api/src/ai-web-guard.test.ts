/**
 * Prompt injection through the web tools: the model may only open pages the user sent or that a
 * search result or page already read points to, so an injected instruction cannot smuggle data
 * out in a URL it builds. Sign-in links never reach the stored history.
 */
import { afterEach, describe, expect, test } from "bun:test";
import type { AiConfig, ChatMessage, ToolSpec } from "./modules/ai/client.js";
import { runAgentLoop } from "./modules/ai/loop.js";
import { withoutLoginLinks } from "./modules/ai/persistence.js";
import { urlKey, urlKeysIn, WEB_SPECS } from "./modules/ai/tools/web.js";

process.env.AI_RETRY_DELAYS_MS = "0,0";

describe("urlKey", () => {
  test("scheme, www, a trailing slash and the fragment do not matter; the query does", () => {
    expect(urlKey("digdaya.co")).toBe(urlKey("https://www.digdaya.co/"));
    expect(urlKey("http://digdaya.co/blog/#top")).toBe(urlKey("https://digdaya.co/blog"));
    expect(urlKey("https://digdaya.co/?d=x")).not.toBe(urlKey("https://digdaya.co/"));
    expect(urlKey("file:///etc/passwd")).toBeNull();
  });

  test("finds URLs in a sentence, with or without a scheme", () => {
    expect(urlKeysIn("cek digdaya.co dan https://example.org/a?b=1, lalu ringkas.")).toEqual(["digdaya.co", "example.org/a?b=1"]);
  });
});

describe("withoutLoginLinks", () => {
  test("drops the code of a sign-in link, and its next page", () => {
    const reply = "Buka https://naya.digdaya.co/#login=ta_login_abc123&next=%2Fcontent untuk melihatnya.";
    expect(withoutLoginLinks(reply)).toBe("Buka https://naya.digdaya.co/#login=[link sekali pakai, sudah dikirim] untuk melihatnya.");
    expect(withoutLoginLinks("tanpa link")).toBe("tanpa link");
  });
});

describe("scrape_webpage in the agent loop", () => {
  const config: AiConfig = { baseUrl: "https://ai.test/v1", apiKey: "k", model: "test" };
  const tools: ToolSpec[] = WEB_SPECS.filter((t) => t.function.name === "scrape_webpage");
  const ctx = { workspaceId: "ws-web-guard", roleName: "Owner", employee: { id: "e1", userId: null } as any };
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** A provider that asks to scrape each URL in turn, then answers; and pages that are fetched. */
  async function run(userText: string, scrapes: string[], pages: Record<string, string> = {}) {
    const fetched: string[] = [];
    const toolReplies: unknown[] = [];
    let turn = 0;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const target = String(input);
      if (target.startsWith("https://ai.test/")) {
        const body = JSON.parse(String(init!.body)) as { messages: ChatMessage[] };
        const last = body.messages.at(-1)!;
        if (last.role === "tool") toolReplies.push(JSON.parse(String(last.content)));
        const url = scrapes[turn++];
        const message = url
          ? { role: "assistant", content: null, tool_calls: [{ id: `c${turn}`, type: "function", function: { name: "scrape_webpage", arguments: JSON.stringify({ url, include_links: true }) } }] }
          : { role: "assistant", content: "selesai" };
        return new Response(JSON.stringify({ choices: [{ message }] }));
      }
      fetched.push(target);
      return new Response(pages[target] ?? "<html><body>halo</body></html>", { headers: { "content-type": "text/html" } });
    }) as typeof fetch;
    const messages: ChatMessage[] = [{ role: "system", content: "sys" }, { role: "user", content: userText }];
    const reply = await runAgentLoop(config, messages, tools, ctx, "62800", { modelCalled: false, model: "", usage: null });
    return { reply, fetched, toolReplies };
  }

  test("a page the user sent is read", async () => {
    const { reply, fetched } = await run("ringkas http://93.184.215.14/promo ya", ["http://93.184.215.14/promo"]);
    expect(reply).toBe("selesai");
    expect(fetched).toEqual(["http://93.184.215.14/promo"]);
  });

  test("a URL the model built (data in the query) is refused before any request", async () => {
    const { fetched, toolReplies } = await run("ringkas http://93.184.215.14/promo", [
      "http://93.184.215.14/promo",
      "http://93.184.215.14/promo?d=6281234567890",
      "http://198.51.100.20/x",
    ]);
    expect(fetched).toEqual(["http://93.184.215.14/promo"]);
    expect(toolReplies.slice(1)).toEqual([expect.objectContaining({ ok: false }), expect.objectContaining({ ok: false })]);
  });

  test("a link on a page already read may be followed", async () => {
    const pages = { "http://93.184.215.14/": '<html><body><a href="/tentang">Tentang</a></body></html>' };
    const { fetched } = await run("buka 93.184.215.14", ["http://93.184.215.14/", "http://93.184.215.14/tentang"], pages);
    expect(fetched).toEqual(["http://93.184.215.14/", "http://93.184.215.14/tentang"]);
  });
});
