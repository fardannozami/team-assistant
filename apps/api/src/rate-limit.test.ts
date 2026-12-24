/** Per-IP rate limits: which address counts, the sign-in limit, and what is never limited. */
import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { clientIp, rateLimit } from "./lib/rate-limit.js";

/** What Bun.serve passes as the second argument of fetch, for one socket address. */
const from = (address: string) => ({ requestIP: () => ({ address }) });

describe("clientIp", () => {
  const app = new Hono().get("/", (c) => c.text(clientIp(c) ?? "none"));
  const ip = async (socket: string | null, forwarded?: string) =>
    (await app.request("/", { headers: forwarded ? { "x-forwarded-for": forwarded } : {} }, socket ? from(socket) : undefined)).text();

  test("a public socket is the client, whatever it claims", async () => {
    expect(await ip("203.0.113.9")).toBe("203.0.113.9");
    expect(await ip("203.0.113.9", "1.2.3.4")).toBe("203.0.113.9");
  });

  test("behind Caddy (a private socket), the address Caddy appended", async () => {
    expect(await ip("127.0.0.1", "1.2.3.4, 198.51.100.7")).toBe("198.51.100.7");
    expect(await ip("172.18.0.1", "198.51.100.7")).toBe("198.51.100.7");
    expect(await ip("::ffff:10.0.0.2", "198.51.100.7")).toBe("198.51.100.7");
    expect(await ip("172.18.0.5")).toBe("172.18.0.5");
    // 172.32.x is public.
    expect(await ip("172.32.0.1", "198.51.100.7")).toBe("172.32.0.1");
  });

  test("unknown without a Bun server", async () => {
    expect(await ip(null)).toBe("none");
  });
});

describe("rateLimit", () => {
  test("429 with Retry-After past the limit, per IP, and never without an IP", async () => {
    const app = new Hono().use("*", rateLimit({ name: "t", limit: 2, windowMs: 60_000 })).get("/", (c) => c.text("ok"));
    const hit = (address?: string) => app.request("/", {}, address ? from(address) : undefined);

    expect((await hit("203.0.113.1")).status).toBe(200);
    expect((await hit("203.0.113.1")).status).toBe(200);
    const limited = await hit("203.0.113.1");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await hit("203.0.113.2")).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await hit()).status).toBe(200);
  });

  test("the API limits sign-in links per IP but leaves readiness checks alone", async () => {
    const { app } = await import("./index.js");
    const redeem = () =>
      app.request("/auth/link/redeem", { method: "POST", body: JSON.stringify({ code: "nope", app: "naya" }) }, from("198.51.100.50"));
    for (let i = 0; i < 60; i++) expect((await redeem()).status).toBe(400);
    expect((await redeem()).status).toBe(429);
    for (let i = 0; i < 700; i++) {
      const res = await app.request("/ready", {}, from("198.51.100.50"));
      if (res.status !== 200) throw new Error(`/ready answered ${res.status}`);
    }
  });

  test("behind one NAT address, each signed-in token has its own allowance; workers have none", async () => {
    const { app } = await import("./index.js");
    const nat = from("198.51.100.60");
    // No such route: the limit is checked first, and nothing behind it needs the database.
    const call = (headers: Record<string, string>) => app.request("/no-such-route", { headers }, nat);
    const statuses = async (headers: Record<string, string>, n: number) => {
      const seen = new Set<number>();
      for (let i = 0; i < n; i++) seen.add((await call(headers)).status);
      return seen;
    };

    // Properly signed: counted per token, not per address.
    const { sign } = await import("hono/jwt");
    const signed = async () => ({ authorization: `Bearer ${await sign({ sub: crypto.randomUUID() }, process.env.JWT_SECRET ?? "dev-secret-change-me")}` });
    const [a, b] = [await signed(), await signed()];
    expect(await statuses(a, 600)).toEqual(new Set([404]));
    expect((await call(a)).status).toBe(429);
    expect((await call(b)).status).toBe(404);

    // A made-up internal token is just another anonymous caller from that address.
    expect(await statuses({ "x-internal-token": "guess" }, 600)).not.toContain(429);
    expect((await call({ "x-internal-token": "guess" })).status).toBe(429);
    // The real one (the scheduler) is never limited.
    const real = { "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "dev-internal-token", "x-workspace-id": "not-a-uuid" };
    expect(await statuses(real, 650)).not.toContain(429);
  });
});

describe("made-up tokens", () => {
  test("a new one per request does not escape the address's limit", async () => {
    const { app } = await import("./index.js");
    const call = (token: string) => app.request("/no-such-route", { headers: { authorization: `Bearer ${token}` } }, from("198.51.100.70"));
    for (let i = 0; i < 600; i++) expect((await call(i < 3 ? `ta_agent_x${i}` : `x${i}`)).status).toBe(404);
    expect((await call("another")).status).toBe(429);
    expect((await call("ta_agent_another")).status).toBe(429);
  });
});

describe("internal token", () => {
  test("is accepted only straight from an internal service, never through the reverse proxy", async () => {
    const { isInternalCall } = await import("./modules/auth/index.js");
    const app = new Hono().get("/", (c) => c.text(String(isInternalCall(c))));
    const token = process.env.INTERNAL_API_TOKEN ?? "dev-internal-token";
    const call = async (headers: Record<string, string>) => (await app.request("/", { headers })).text();
    expect(await call({ "x-internal-token": token })).toBe("true");
    expect(await call({ "x-internal-token": token, "x-forwarded-for": "203.0.113.9" })).toBe("false");
    expect(await call({ "x-internal-token": token, forwarded: "for=203.0.113.9" })).toBe("false");
    expect(await call({ "x-internal-token": `${token}x` })).toBe("false");
    expect(await call({})).toBe("false");
  });
});
