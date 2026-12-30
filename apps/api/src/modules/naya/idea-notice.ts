import { nayaIdeaVerdict, nayaSees, type NayaIdeaVerdict } from "@repo/shared";
import { createDbClient, employees, nayaDiscussions, nayaIdeaChecks, roles, users } from "@repo/database";
import { and, eq } from "drizzle-orm";
import { appUrl, createLoginLink, HANDOVER_LINK_TTL_MS } from "../auth/login-links.js";
import { normalizePhoneNumber, sendText } from "../whatsapp/service.js";
import { loggableError } from "../../lib/log-error.js";
import { logger } from "../whatsapp/bot/state.js";

// Tells whoever sent an idea over WhatsApp (CEK LAKU, discussions.ts) how its check ended. The
// discussion it came from names the check in `task_id`; a check made on the web page has none.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const VERDICT: Record<NayaIdeaVerdict, string> = { LAKU: "Berpotensi laku", VALIDASI: "Perlu validasi", SULIT: "Sulit laku" };
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

type Outcome = Pick<typeof nayaIdeaChecks.$inferSelect, "idea" | "status" | "error" | "score" | "summary">;

export function ideaNoticeText(check: Outcome, link: string): string {
  const name = `"${cut(check.idea.split("\n")[0]!, 120)}"`;
  const tail = [link, "Link hanya untuk Anda, sekali pakai, berlaku 12 jam; setelah itu ketik NAYA untuk link baru."];
  if (check.status !== "done" || check.score === null) {
    return ["Cek Laku gagal ⚠️", name, cut(check.error || "Cek gagal.", 300), "", "Buka lalu klik Cek ulang:", ...tail].join("\n");
  }
  return [
    "Cek Laku selesai ✅",
    name,
    "",
    `*${VERDICT[nayaIdeaVerdict(check.score)]}* · skor ${check.score}/100`,
    ...(check.summary ? ["", check.summary] : []),
    "",
    "Laporan lengkap:",
    ...tail,
  ].join("\n");
}

async function notify(id: string) {
  const [row] = await db
    .select({ check: nayaIdeaChecks, phone: employees.phone, active: employees.isActive, userId: users.id, userActive: users.isActive, role: roles.name })
    .from(nayaIdeaChecks)
    .innerJoin(nayaDiscussions, and(eq(nayaDiscussions.workspaceId, nayaIdeaChecks.workspaceId), eq(nayaDiscussions.kind, "ceklaku"), eq(nayaDiscussions.taskId, id)))
    .innerJoin(employees, eq(employees.id, nayaDiscussions.employeeId))
    .innerJoin(users, eq(users.id, nayaDiscussions.userId))
    .leftJoin(roles, eq(roles.id, users.roleId))
    .where(eq(nayaIdeaChecks.id, id))
    .limit(1);
  if (!row?.phone || !row.active || !row.userActive || !nayaSees(row.role, "ideas") || !appUrl("naya")) return;
  const link = await createLoginLink(row.userId, "naya", HANDOVER_LINK_TTL_MS, `/ideas/${id}`);
  await sendText(row.check.workspaceId, `${normalizePhoneNumber(row.phone)}@s.whatsapp.net`, ideaNoticeText(row.check, link));
}

/** Not awaited by callers: WhatsApp paces its sends, and the check is saved either way. */
export function notifyIdeaOutcome(id: string): void {
  notify(id).catch((error) => logger.warn({ ideaCheckId: id, error: loggableError(error) }, "Could not send the Cek Laku outcome over WhatsApp"));
}
