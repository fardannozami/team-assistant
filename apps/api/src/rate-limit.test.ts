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
    for (let i = 0; i < 20; i++) expect((await redeem()).status).toBe(400);
    expect((await redeem()).status).toBe(429);
    for (let i = 0; i < 700; i++) {
      const res = await app.request("/ready", {}, from("198.51.100.50"));
      if (res.status !== 200) throw new Error(`/ready answered ${res.status}`);
    }
  });
});
