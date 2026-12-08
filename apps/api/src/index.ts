import { Hono } from "hono";
import { cors } from "hono/cors";
import pino from "pino";
import { auth } from "./modules/auth/index.js";
import { employeesApi } from "./modules/employees/index.js";
import { rolesApi } from "./modules/roles/index.js";
import { schedulesApi } from "./modules/schedules/index.js";
import { checkinsApi } from "./modules/checkins/index.js";
import { standupsApi } from "./modules/standups/index.js";
import { holidaysApi } from "./modules/holidays/index.js";
import { reportsApi } from "./modules/reports/index.js";
import { teamsApi } from "./modules/teams/index.js";
import { whatsapp } from "./modules/whatsapp/index.js";
import { aiApi } from "./modules/ai/index.js";
import { githubApi } from "./modules/github/index.js";
import { figmaApi } from "./modules/figma/index.js";
import { usersApi } from "./modules/users/index.js";
import { projectsApi } from "./modules/projects/index.js";
import { feesApi } from "./modules/fees/index.js";
import { nayaApi } from "./modules/naya/index.js";
import { mcpApi } from "./modules/mcp/index.js";
import { auditApi } from "./modules/audit/index.js";
import { startAllWhatsApp, stopAllWhatsApp } from "./modules/whatsapp/service.js";
import { HttpError } from "./lib/http-error.js";
import { isBadInputError } from "./lib/db.js";
import { rateLimit } from "./lib/rate-limit.js";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

const app = new Hono();

// The dashboard (WEB_URL), Naya (NAYA_WEB_URL) and any extra CORS_ORIGINS may call the API
// from a browser. Without WEB_URL (local development) every origin is allowed.
const allowedOrigins = [process.env.WEB_URL, process.env.NAYA_WEB_URL, ...(process.env.CORS_ORIGINS ?? "").split(",")]
  .map((url) => (url ?? "").trim().replace(/\/+$/, ""))
  .filter(Boolean);
function corsOrigin(origin: string): string | null {
  if (!process.env.WEB_URL) return origin || "*";
  return allowedOrigins.includes(origin) ? origin : null;
}

app.use(
  "*",
  cors({
    origin: corsOrigin,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "x-internal-token"],
    credentials: true,
  }),
);

// Per client IP, after CORS so a 429 still reaches the browser. Generous for
// everything (the dashboards poll every 5-15 s); strict where anyone can call
// without signing in.
const apiLimit = rateLimit({ name: "api", limit: 600, windowMs: 60_000 });
app.use("*", (c, next) => (c.req.path === "/health" || c.req.path === "/ready" ? next() : apiLimit(c, next)));
const signInLimit = rateLimit({ name: "sign-in", limit: 20, windowMs: 60_000 });
for (const path of ["/auth/google", "/auth/google/callback", "/auth/link/redeem", "/users/invites/info/*"]) {
  app.use(path, signInLimit);
}

app.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json({ error: err.message }, err.status);
  }
  if (isBadInputError(err)) {
    return c.json({ error: "Invalid input" }, 400);
  }
  logger.error(err, "Unhandled request error");
  return c.json({ error: "Internal server error" }, 500);
});

app.get("/", (c) => c.json({ message: "Hello from Hono!" }));

app.get("/health", (c) => {
  logger.info("health check");
  return c.json({ status: "ok" });
});

app.get("/ready", (c) => {
  return c.json({ status: "ready" });
});

app.route("/auth", auth);
app.route("/employees", employeesApi);
app.route("/teams", teamsApi);
app.route("/roles", rolesApi);
app.route("/schedules", schedulesApi);
app.route("/standups", standupsApi);
app.route("/checkins", checkinsApi);
app.route("/holidays", holidaysApi);
app.route("/reports", reportsApi);
app.route("/whatsapp", whatsapp);
app.route("/ai", aiApi);
app.route("/github", githubApi);
app.route("/figma", figmaApi);
app.route("/users", usersApi);
app.route("/projects", projectsApi);
app.route("/fees", feesApi);
app.route("/naya", nayaApi);
app.route("/mcp", mcpApi);
app.route("/audit-logs", auditApi);

export { app };

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4000);
  logger.info({ port }, "Server running");
  startAllWhatsApp().catch((e) => logger.error(e));
  // Bun closes a connection idle for 10 s by default; paced WhatsApp sends
  // (standup prompts to the whole team) keep a request open far longer.
  Bun.serve({ fetch: app.fetch, port, idleTimeout: 255 });

  // Registered once per process: `bun --hot` re-evaluates this module.
  const g = globalThis as any;
  if (!g.__taSignalHandlers) {
    g.__taSignalHandlers = true;
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.on(signal, async () => {
        logger.info({ signal }, "Shutting down");
        try {
          await stopAllWhatsApp();
        } catch (e) {
          logger.error(e);
        }
        process.exit(0);
      });
    }
  }
}