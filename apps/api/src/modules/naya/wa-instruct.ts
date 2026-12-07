import { nayaCan } from "@repo/shared";
import { createDbClient, nayaBrands, roles, users } from "@repo/database";
import { asc, eq } from "drizzle-orm";
import { appUrl, createLoginLink, HANDOVER_LINK_TTL_MS } from "../auth/login-links.js";
import { HttpError } from "../../lib/http-error.js";
import { isOperatorWorkspace } from "../../lib/operator.js";
import { ensureEmployeeAccount, type EmployeeRef } from "./accounts.js";
import { hermesConfigured } from "./bridge.js";
import { createInstruction } from "./instruct.js";
import { cardPath } from "./notify.js";

// "TUGAS" over WhatsApp: an instruction to Naya from Owner, Admin or PM, the same as the dashboard's
// "Instruksi ke Naya". The first line is the title, the next lines the details, and a "#Brand" line
// picks a Brand Bible (the default brand without one). The reply links straight to the card; the
// instructor hears back on WhatsApp when the AI is done and when the result is approved (notify.ts).

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const KEYWORD = /^\s*TUGAS(?=\s|:|$)[\s:]*/i;
/** A "#Brand" line: no space after the #, so a Markdown heading ("# Tujuan") stays in the details. */
const BRAND_LINE = /^#(\S.*)$/;
const NO_BRAND = new Set(["tanpa", "tanpabrand", "none"]);
const TITLE_MAX = 200;

export function isTugasKeyword(body: string): boolean {
  return KEYWORD.test(body);
}

/** "#Klien Retail", "#klienretail" and "#KLIEN-RETAIL" all name the same brand. */
export const brandKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export interface TugasMessage {
  title: string;
  body?: string;
  /** The "#Brand" line as written; null for "#tanpa" (no brand); undefined: the default brand. */
  brand?: string | null;
}

/** The instruction in a TUGAS message; null when only the keyword was sent. */
export function parseTugas(text: string): TugasMessage | null {
  let brand: string | null | undefined;
  const lines: string[] = [];
  for (const line of text.replace(KEYWORD, "").split(/\r?\n/)) {
    const tag = BRAND_LINE.exec(line.trim());
    if (tag) brand = NO_BRAND.has(brandKey(tag[1]!)) ? null : tag[1]!.trim();
    else lines.push(line.trimEnd());
  }
  while (lines.length && !lines[0]!.trim()) lines.shift();
  if (!lines.length) return null;
  const first = lines[0]!.trim();
  const rest = lines.slice(1).join("\n").trim();
  // A long first line: a shortened title, and the whole text stays in the details.
  if (first.length > TITLE_MAX) {
    return { title: `${first.slice(0, 120).trimEnd()}…`, body: [first, rest].filter(Boolean).join("\n"), brand };
  }
  return { title: first, ...(rest ? { body: rest } : {}), brand };
}

const HELP = [
  "Kirim instruksi ke tim AI Naya dengan format:",
  "",
  "TUGAS <judul>",
  "<detail, boleh beberapa baris>",
  "#<nama brand> (opsional)",
  "",
  "Tanpa baris #, dipakai brand default; tulis #tanpa untuk tanpa brand.",
];

/**
 * The reply to "TUGAS ...", or null when Naya is not set up here. Creates the card and answers with
 * a sign-in link to it, or says why it could not.
 */
export async function tugasReply(employee: EmployeeRef, text: string): Promise<string | null> {
  if (!appUrl("naya")) return null;
  if (!hermesConfigured() || !isOperatorWorkspace(employee.workspaceId)) return "Tim AI Naya belum aktif di workspace ini.";
  const userId = await ensureEmployeeAccount(employee);
  if (!userId) return "Akun Naya Anda sedang dinonaktifkan. Hubungi admin.";
  const [user] = await db.select({ name: users.name, role: roles.name }).from(users).leftJoin(roles, eq(roles.id, users.roleId)).where(eq(users.id, userId)).limit(1);
  const role = user?.role ?? null;
  if (!nayaCan(role, "instruct")) return "Instruksi ke Naya hanya untuk Owner, Admin, dan PM.";

  const brands = await db
    .select({ id: nayaBrands.id, name: nayaBrands.name, isDefault: nayaBrands.isDefault })
    .from(nayaBrands)
    .where(eq(nayaBrands.workspaceId, employee.workspaceId))
    .orderBy(asc(nayaBrands.name));
  const names = brands.map((brand) => `${brand.name}${brand.isDefault ? " (default)" : ""}`).join(", ");
  const message = parseTugas(text);
  if (!message) return [...HELP, ...(names ? ["", `Brand: ${names}`] : [])].join("\n");

  const brand = message.brand === undefined
    ? brands.find((item) => item.isDefault)
    : message.brand === null ? undefined : brands.find((item) => brandKey(item.name) === brandKey(message.brand!));
  if (message.brand && !brand) return `Brand "${message.brand}" tidak ditemukan.${names ? ` Brand yang ada: ${names}.` : " Belum ada brand di Brand Bible."}`;
  if ((message.body?.length ?? 0) > 3500) return "Detail terlalu panjang untuk WhatsApp (maksimal 3500 karakter). Pakai dashboard Naya untuk instruksi sepanjang itu.";

  let card: { id: string; board: string };
  try {
    card = await createInstruction(
      employee.workspaceId,
      { title: message.title, body: message.body, pic: "auto", brandId: brand?.id },
      { id: userId, name: user?.name ?? employee.name, role },
      "whatsapp",
    );
  } catch (error) {
    if (error instanceof HttpError) return `Instruksi belum terkirim: ${error.message}`;
    throw error;
  }
  const link = await createLoginLink(userId, "naya", HANDOVER_LINK_TTL_MS, cardPath(card.board, card.id));
  return [
    "Instruksi diterima ✅",
    `"${message.title}"`,
    `Brand: ${brand?.name ?? "tanpa brand"}`,
    "",
    "Naya akan mengabari Anda di sini saat AI selesai dan saat hasilnya disetujui.",
    "",
    "Pantau kartunya:",
    link,
    "Link hanya untuk Anda, sekali pakai, berlaku 12 jam; setelah itu ketik NAYA untuk link baru.",
  ].join("\n");
}
