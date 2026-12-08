/**
 * The assistant when its AI provider fails: a passing overload is tried again, and when it keeps
 * failing the operator workspace's turn goes to Claude Code on the host (claude-worker/discuss.py,
 * played here through the API). The daemon's side needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/ai-fallback.test.ts
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { AiConfig, ToolSpec } from "./modules/ai/client.js";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.AI_RETRY_DELAYS_MS = "0,0";

const config: AiConfig = { baseUrl: "https://ai.test/v1", apiKey: "k", model: "gemini-test" };
const tools: ToolSpec[] = [{ type: "function", function: { name: "list_teams", description: "List teams.", parameters: { type: "object", properties: {} } } }];
const realFetch = globalThis.fetch;
/** Replies the fake provider gives, in order; the last one repeats. */
let replies: { status: number; body: unknown }[] = [];
let providerCalls = 0;

function fakeProvider() {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const target = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!target.startsWith("https://ai.test/")) return realFetch(input, init);
    const reply = replies[Math.min(providerCalls, replies.length - 1)]!;
    providerCalls += 1;
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
}
const ok = (content: string) => ({ status: 200, body: { choices: [{ message: { role: "assistant", content } }] } });
const busy = { status: 503, body: [{ error: { code: 503, message: "This model is currently experiencing high demand.", status: "UNAVAILABLE" } }] };

afterEach(async () => {
  globalThis.fetch = realFetch;
  replies = [];
  providerCalls = 0;
  (await import("./modules/ai/resilient.js")).resetProviderState();
});

describe("retrying the provider", () => {
  test("a passing overload is tried again and then answers", async () => {
    const { chatResilient } = await import("./modules/ai/resilient.js");
    fakeProvider();
    replies = [busy, busy, ok("Halo!")];
    const result = await chatResilient(config, [{ role: "user", content: "hai" }], tools, "ws-without-daemon");
    expect(result.message.content).toBe("Halo!");
    expect(providerCalls).toBe(3);
  });

  test("still busy after the retries, with no Claude: the provider's error, told in Indonesian", async () => {
    const { chatResilient, isTransient } = await import("./modules/ai/resilient.js");
    fakeProvider();
    replies = [busy];
    const error = await chatResilient(config, [{ role: "user", content: "hai" }], tools, "ws-without-daemon").catch((e) => e);
    expect(error.status).toBe(503);
    expect(isTransient(error)).toBe(true);
    expect(providerCalls).toBe(3);
  });

  test("a rejected key or quota is not retried", async () => {
    const { chatResilient } = await import("./modules/ai/resilient.js");
    fakeProvider();
    replies = [{ status: 429, body: { error: "quota" } }];
    await expect(chatResilient(config, [{ role: "user", content: "hai" }], tools, "ws-without-daemon")).rejects.toThrow("429");
    expect(providerCalls).toBe(1);
  });
});

describe("what Claude Code is given and gives back", () => {
  test("the system prompt carries the tools, the prompt the conversation", async () => {
    const { fallbackPrompt } = await import("./modules/ai/claude-fallback.js");
    const { system, prompt } = fallbackPrompt(
      [
        { role: "system", content: "Kamu Team Assistant." },
        { role: "user", content: "tim apa saja?" },
        { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "list_teams", arguments: "{}" } }] },
        { role: "tool", tool_call_id: "c1", content: "{\"ok\":true,\"data\":\"Design, Dev\"}" },
      ],
      tools,
    );
    expect(system).toContain("Kamu Team Assistant.");
    expect(system).toContain("- list_teams: List teams.");
    expect(prompt).toContain("[pengguna] tim apa saja?");
    expect(prompt).toContain("[asisten memanggil tool list_teams (c1) dengan {}]");
    expect(prompt).toContain("Design, Dev");
  });

  test("a tool call becomes one; an unknown tool or bad arguments do not slip through", async () => {
    const { fallbackMessage } = await import("./modules/ai/claude-fallback.js");
    const call = fallbackMessage({ action: "tool", tool: "list_teams", arguments: "{\"x\":1}" }, tools);
    expect(call.tool_calls?.[0]?.function).toEqual({ name: "list_teams", arguments: "{\"x\":1}" });
    expect(fallbackMessage({ action: "tool", tool: "list_teams", arguments: "not json" }, tools).tool_calls?.[0]?.function.arguments).toBe("{}");
    expect(fallbackMessage({ action: "tool", tool: "drop_database", reply: "Tidak bisa." }, tools)).toEqual({ role: "assistant", content: "Tidak bisa." });
    expect(fallbackMessage({ action: "reply", reply: "  Halo  " }, tools)).toEqual({ role: "assistant", content: "Halo" });
  });
});

describe.skipIf(!url)("Claude Code takes over", () => {
  let db: any;
  let schema: typeof import("@repo/database");
  let app: typeof import("./index.js").app;
  let workspaceId: string;
  const env = { ...process.env };
  const daemon = (path: string, init: RequestInit = {}) =>
    app.request(`/ai/fallback${path}`, { ...init, headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": workspaceId } });

  beforeAll(async () => {
    delete process.env.OPERATOR_WORKSPACE_ID;
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    app = (await import("./index.js")).app;
    workspaceId = (await schema.createWorkspace(db, { name: "Fallback test" })).id;
  });

  afterAll(async () => {
    const { eq } = await import("drizzle-orm");
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    process.env = env;
  });

  /** The daemon: takes the next turn and answers it with `answer`. */
  async function claudeAnswers(answer: Record<string, string>) {
    for (let i = 0; i < 50; i++) {
      const { turn } = await (await daemon("/next?wait=1")).json();
      if (turn) {
        expect(turn.schema.required).toEqual(["action"]);
        return { turn, posted: await (await daemon(`/${turn.id}/answer`, { method: "POST", body: JSON.stringify({ answer }) })).json() };
      }
    }
    throw new Error("no turn");
  }

  test("only the internal token may poll", async () => {
    expect((await app.request("/ai/fallback/next")).status).toBe(401);
  });

  test("the provider stays busy: Claude answers, with a tool call, and the next turn skips the provider", async () => {
    const { chatResilient, CLAUDE_FALLBACK_MODEL } = await import("./modules/ai/resilient.js");
    // A poll marks the daemon as there.
    expect(await (await daemon("/next?wait=0")).json()).toEqual({ turn: null });
    fakeProvider();
    replies = [busy];

    const first = chatResilient(config, [{ role: "system", content: "S" }, { role: "user", content: "tim apa saja?" }], tools, workspaceId);
    const { turn } = await claudeAnswers({ action: "tool", tool: "list_teams", arguments: "{}" });
    expect(turn.prompt).toContain("tim apa saja?");
    const result = await first;
    expect(result.model).toBe(CLAUDE_FALLBACK_MODEL);
    expect(result.message.tool_calls?.[0]?.function.name).toBe("list_teams");
    expect(providerCalls).toBe(3);

    const second = chatResilient(config, [{ role: "user", content: "makasih" }], tools, workspaceId);
    await claudeAnswers({ action: "reply", reply: "Sama-sama!" });
    expect((await second).message.content).toBe("Sama-sama!");
    expect(providerCalls).toBe(3);
  });

  test("Claude failing too gives the turn up", async () => {
    const { chatWithClaude } = await import("./modules/ai/claude-fallback.js");
    await daemon("/next?wait=0");
    const pending = chatWithClaude(workspaceId, [{ role: "user", content: "hai" }], tools);
    const { turn } = await (await daemon("/next?wait=1")).json();
    await daemon(`/${turn.id}/answer`, { method: "POST", body: JSON.stringify({ error: "claude exited 1" }) });
    await expect(pending).rejects.toThrow("claude exited 1");
    // Nobody takes a turn in time: it fails rather than hanging.
    await expect(chatWithClaude(workspaceId, [{ role: "user", content: "hai" }], tools, 50)).rejects.toThrow("timed out");
  });
});
