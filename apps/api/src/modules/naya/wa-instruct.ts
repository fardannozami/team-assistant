import { nayaCan, nayaSees, withImageMarkers } from "@repo/shared";
import { createDbClient, nayaBrands, roles, users } from "@repo/database";
import { asc, eq } from "drizzle-orm";
import { appUrl, createLoginLink, HANDOVER_LINK_TTL_MS } from "../auth/login-links.js";
import { HttpError } from "../../lib/http-error.js";
import { isOperatorWorkspace } from "../../lib/operator.js";
import { ensureEmployeeAccount, type EmployeeRef } from "./accounts.js";
import { hermesConfigured } from "./bridge.js";
import { createInstruction } from "./instruct.js";
import { cardPath } from "./notify.js";
import { brandKey, discussionReply, hasOpenIdea, pickBrand, splitBrand, startChat, startDiscussion, startIdea, type BrandList, type Instructor, type SentDocument } from "./discussions.js";

// "DISKUSI" over WhatsApp: a free chat with Naya for any member (discussions.ts); STOP ends it.
// "CEK LAKU" over WhatsApp: an idea for the marketing council, from Owner, Admin or PM (discussions.ts).
// "TUGAS" over WhatsApp: an instruction to Naya from Owner, Admin or PM, the same as the dashboard's
// "Instruksi ke Naya". It is talked through with Naya first (discussions.ts) and goes to the agents
// on KIRIM; "TUGAS LANGSUNG" sends it straight away. The first line is the title, the next lines the
// details, and a "#Brand" line picks a Brand Bible (the default brand without one). The reply links
// straight to the card; the instructor hears back on WhatsApp when the AI is done and when the
// result is approved (notify.ts).

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const KEYWORD = /^\s*TUGAS(?=\s|:|$)[\s:]*/i;
/** "TUGAS LANGSUNG ...": no discussion, the card is made now. */
const DIRECT = /^LANGSUNG(?=\s|:|$)[\s:]*/i;
const TITLE_MAX = 200;

export function isTugasKeyword(body: string): boolean {
  return KEYWORD.test(body);
}

/** "DISKUSI [topik]": a free chat with Naya, for any member. */
const CHAT_KEYWORD = /^\s*DISKUSI(?=\s|:|$)[\s:]*/i;

export function isDiskusiKeyword(body: string): boolean {
  return CHAT_KEYWORD.test(body);
}

/** "CEK LAKU [ide]": the idea and its target market go to Cek Laku. */
const IDEA_KEYWORD = /^\s*CEK[\s-]*LAKU(?=\s|:|$)[\s:]*/i;

export function isCekLakuKeyword(body: string): boolean {
  return IDEA_KEYWORD.test(body);
}

export { brandKey, hasOpenIdea };

export interface TugasMessage {
  title: string;
  body?: string;
  /** The "#Brand" line as written; null for "#tanpa" (no brand); undefined: the default brand. */
  brand?: string | null;
}

/** The instruction in a TUGAS message; null when only the keyword was sent. */
export function parseTugas(text: string): TugasMessage | null {
  const { text: rest0, brand } = splitBrand(text.replace(KEYWORD, "").replace(DIRECT, ""));
  const lines = rest0.split("\n");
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
  "Kirim tugas ke tim AI Naya dengan format:",
  "",
  "TUGAS <judul>",
  "<detail, boleh beberapa baris>",
  "#<nama brand> (opsional)",
  "",
  "Naya mendiskusikannya dulu dengan Anda; balas KIRIM bila brief sudah pas, atau BATAL.",
  "TUGAS LANGSUNG <judul> mengirim tanpa diskusi.",
  "Tanpa baris #, dipakai brand default; tulis #tanpa untuk tanpa brand.",
];

/** The Naya account behind this number, with its web role (which decides what it may do there), or why there is none. */
export async function nayaAccountOf(employee: EmployeeRef): Promise<Instructor | string> {
  const userId = await ensureEmployeeAccount(employee);
  if (!userId) return "Akun Naya Anda sedang dinonaktifkan. Hubungi admin.";
  const [user] = await db.select({ name: users.name, role: roles.name }).from(users).leftJoin(roles, eq(roles.id, users.roleId)).where(eq(users.id, userId)).limit(1);
  return { userId, name: user?.name ?? employee.name, role: user?.role ?? null };
}

/** Who may instruct Naya from this number: their account, or why not. */
export async function instructorFor(employee: EmployeeRef): Promise<Instructor | string> {
  if (!hermesConfigured() || !isOperatorWorkspace(employee.workspaceId)) return "Tim AI Naya belum aktif di workspace ini.";
  const who = await nayaAccountOf(employee);
  if (typeof who === "string") return who;
  if (!nayaCan(who.role, "instruct")) return "Instruksi ke Naya hanya untuk Owner, Admin, dan PM.";
  return who;
}

export const brandsOf = (workspaceId: string): Promise<BrandList> =>
  db
    .select({ id: nayaBrands.id, name: nayaBrands.name, isDefault: nayaBrands.isDefault })
    .from(nayaBrands)
    .where(eq(nayaBrands.workspaceId, workspaceId))
    .orderBy(asc(nayaBrands.name));

/**
 * The reply to "TUGAS ...", or null when Naya is not set up here. Starts a discussion with Naya,
 * or with LANGSUNG makes the card now and answers with a sign-in link to it.
 */
export async function tugasReply(employee: EmployeeRef, text: string, images: string[] = []): Promise<string | null> {
  if (!appUrl("naya")) return null;
  const who = await instructorFor(employee);
  if (typeof who === "string") return who;
  const brands = await brandsOf(employee.workspaceId);
  const names = brands.map((brand) => `${brand.name}${brand.isDefault ? " (default)" : ""}`).join(", ");
  const message = parseTugas(text);
  if (!message) return [...HELP, ...(names ? ["", `Brand: ${names}`] : [])].join("\n");

  const direct = DIRECT.test(text.replace(KEYWORD, ""));
  if (!direct) return startDiscussion(employee, who, text.replace(KEYWORD, ""), brands, images);

  const picked = pickBrand(brands, message.brand);
  if (picked.error) return picked.error;
  const brandId = picked.brandId === undefined ? brands.find((item) => item.isDefault)?.id : (picked.brandId ?? undefined);
  const brand = brands.find((item) => item.id === brandId);
  if ((message.body?.length ?? 0) > 3500) return "Detail terlalu panjang untuk WhatsApp (maksimal 3500 karakter). Pakai dashboard Naya untuk instruksi sepanjang itu.";
  // Photos sent with the TUGAS go on the card for the agents to see.
  const body = withImageMarkers(message.body ?? "", images) || undefined;

  let card: { id: string; board: string };
  try {
    card = await createInstruction(
      employee.workspaceId,
      { title: message.title, body, pic: "auto", brandId },
      { id: who.userId, name: who.name, role: who.role },
      "whatsapp",
    );
  } catch (error) {
    if (error instanceof HttpError) return `Instruksi belum terkirim: ${error.message}`;
    throw error;
  }
  const link = await createLoginLink(who.userId, "naya", HANDOVER_LINK_TTL_MS, cardPath(card.board, card.id));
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

/**
 * The reply to "DISKUSI ...": a chat with Naya, open to every member whose account is active. Null
 * when Naya is not set up here.
 */
export async function diskusiReply(employee: EmployeeRef, text: string, images: string[] = []): Promise<string | null> {
  if (!appUrl("naya")) return null;
  // The host daemon answers the operator workspace only.
  if (!isOperatorWorkspace(employee.workspaceId)) return "Diskusi dengan Naya belum aktif di workspace ini.";
  const who = await nayaAccountOf(employee);
  if (typeof who === "string") return who;
  return startChat(employee, who, text.replace(CHAT_KEYWORD, ""), await brandsOf(employee.workspaceId), images);
}

/** The reply to "CEK LAKU ...": Naya gathers the idea first. Null when Naya is not set up here. */
export async function cekLakuReply(employee: EmployeeRef, text: string, images: string[] = [], document?: SentDocument): Promise<string | null> {
  if (!appUrl("naya")) return null;
  if (!isOperatorWorkspace(employee.workspaceId)) return "Cek Laku belum aktif di workspace ini.";
  const who = await nayaAccountOf(employee);
  if (typeof who === "string") return who;
  if (!nayaSees(who.role, "ideas")) return "Cek Laku hanya untuk Owner, Admin, dan PM.";
  return startIdea(employee, who, text.replace(IDEA_KEYWORD, ""), images, document);
}

/** A message for an open discussion (or LANJUT); null when there is none or it is a known command, "" when Naya answers later. */
export function discussionMessageReply(employee: EmployeeRef, body: string, images: string[] = [], document?: SentDocument): Promise<string | null> {
  return discussionReply(employee, body, () => brandsOf(employee.workspaceId), images, document);
}
