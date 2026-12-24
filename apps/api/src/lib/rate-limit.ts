import type { Context, MiddlewareHandler } from "hono";
import pino from "pino";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

/*
 * In-memory, fixed-window rate limits, per client IP unless a route keys them
 * otherwise. One API process holds
 * every WhatsApp socket, so the API never runs as several replicas and memory
 * is enough; a restart simply starts every window over.
 */

type Server = { requestIP?: (request: Request) => { address: string } | null };

/** Loopback, private and link-local addresses: Caddy on the host, or a container on the Docker network. */
function isPrivate(address: string): boolean {
  const ip = address.replace(/^::ffff:/i, "");
  if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(ip)) return true;
  const second = /^172\.(\d+)\./.exec(ip);
  if (second && Number(second[1]) >= 16 && Number(second[1]) <= 31) return true;
  return ip === "::1" || /^f[cd][0-9a-f]{2}:/i.test(ip) || /^fe80:/i.test(ip);
}

/**
 * The caller's IP, or null when unknown (no Bun server, e.g. app.request in
 * tests). X-Forwarded-For counts only when the connection itself comes from a
 * private address, i.e. through Caddy: port 4000 is also reachable directly,
 * and there anyone can write that header. Its last entry is the one Caddy
 * added, the only one a client cannot forge.
 */
export function clientIp(c: Context): string | null {
  const socket = (c.env as Server | undefined)?.requestIP?.(c.req.raw)?.address ?? null;
  if (!socket || !isPrivate(socket)) return socket;
  const forwarded = c.req.header("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return forwarded?.at(-1) ?? socket;
}

type Window = { count: number; resetAt: number };

const buckets = new Map<string, Window>();
let nextSweep = 0;

function sweep(now: number) {
  if (now < nextSweep) return;
  nextSweep = now + 60_000;
  for (const [key, window] of buckets) if (window.resetAt <= now) buckets.delete(key);
}

/**
 * Answers 429 with Retry-After once a key makes more than `limit` requests within `windowMs`.
 * The key is the client IP unless `key` says otherwise; null means "do not limit".
 */
export function rateLimit(options: {
  name: string;
  limit: number;
  windowMs: number;
  key?: (c: Context) => string | null | Promise<string | null>;
}): MiddlewareHandler {
  return async (c, next) => {
    const ip = await (options.key ?? clientIp)(c);
    if (!ip) return next();
    const now = Date.now();
    sweep(now);
    const key = `${options.name}:${ip}`;
    let window = buckets.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, window);
    }
    window.count++;
    if (window.count > options.limit) {
      // Once per IP and window, so a flood does not flood the log too.
      if (window.count === options.limit + 1) logger.warn({ limit: options.name, ip, path: c.req.path }, "Rate limit reached");
      c.header("Retry-After", String(Math.ceil((window.resetAt - now) / 1000)));
      return c.json({ error: "Terlalu banyak permintaan. Coba lagi sebentar lagi." }, 429);
    }
    return next();
  };
}
