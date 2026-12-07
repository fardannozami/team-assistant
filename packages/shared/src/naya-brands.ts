import { z } from "zod";

// Brand Bible in Naya: a workspace keeps one or more brands (its own, or a client's). An instruction
// to Naya or a piece of content can name a brand; the workers then put that brand's bible in Claude's
// prompt, so the work is written in its voice, with its words, claims and visual style.

export const NAYA_BRAND_LANGUAGES = ["id", "en"] as const;
export const NAYA_BRAND_ADDRESS = ["Bapak / Ibu", "Anda", "Nama depan"] as const;
/** allowed: may be used; needs_proof: not until there is evidence; per_client: only with the client's written consent. */
export const NAYA_CLAIM_STATUSES = ["allowed", "needs_proof", "per_client"] as const;
export type NayaClaimStatus = (typeof NAYA_CLAIM_STATUSES)[number];

const line = (max: number) => z.string().trim().max(max);
const list = (max: number, each: number) => z.array(z.string().trim().min(1).max(each)).max(max).default([]);
const scale = z.number().int().min(0).max(10);

export const nayaBrandSchema = z.object({
  name: line(80).min(1, "Nama merek wajib diisi"),
  legalName: line(160).default(""),
  tagline: line(200).default(""),
  positioning: line(1000).default(""),
  /** 0 = Formal, 10 = Santai. */
  toneFormal: scale.default(3),
  /** 0 = Teknis, 10 = Awam. */
  toneTechnical: scale.default(5),
  /** 0 = Hangat, 10 = Lugas. */
  toneWarm: scale.default(5),
  language: z.enum(NAYA_BRAND_LANGUAGES).default("id"),
  address: z.enum(NAYA_BRAND_ADDRESS).default("Bapak / Ibu"),
  sampleWriting: line(4000).default(""),
  services: list(40, 80),
  industries: list(40, 80),
  requiredWords: list(30, 200),
  bannedWords: list(30, 200),
  claims: z
    .array(z.object({ claim: line(300).min(1), source: line(300).default(""), status: z.enum(NAYA_CLAIM_STATUSES).default("needs_proof") }))
    .max(40)
    .default([]),
  /** Hex colours, primary first. */
  colors: z.array(z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Warna harus kode hex, mis. #1F6FEB")).max(12).default([]),
  fonts: line(200).default(""),
  logoUrl: z.string().trim().max(1000).regex(/^(https?:\/\/\S+)?$/i, "Link logo harus diawali http(s)://").default(""),
  visualNotes: line(2000).default(""),
  /** Company profile, legal papers and publishable case studies, as links. */
  documents: z
    .array(z.object({ label: line(120).min(1), url: z.string().trim().max(1000).regex(/^https?:\/\/\S+$/i, "Link dokumen harus diawali http(s)://") }))
    .max(30)
    .default([]),
  isDefault: z.boolean().default(false),
});
export type NayaBrandInput = z.infer<typeof nayaBrandSchema>;
export type NayaBrand = NayaBrandInput & { id: string };

/** What is still missing, in the order the page asks for it; the page shows the rest as a percentage. */
export function nayaBrandGaps(brand: NayaBrandInput): string[] {
  const gaps: string[] = [];
  if (!brand.legalName || !brand.tagline || !brand.positioning) gaps.push("identitas perusahaan");
  if (!brand.sampleWriting) gaps.push("contoh tulisan yang disukai");
  if (!brand.services.length) gaps.push("layanan");
  if (!brand.industries.length) gaps.push("industri");
  if (!brand.requiredWords.length && !brand.bannedWords.length) gaps.push("kata wajib & dilarang");
  if (!brand.claims.some((claim) => claim.status === "allowed")) gaps.push("klaim yang boleh dipakai");
  const unproven = brand.claims.filter((claim) => claim.status === "needs_proof").length;
  if (unproven) gaps.push(`${unproven} klaim tanpa bukti`);
  if (!brand.colors.length || !brand.fonts) gaps.push("warna & font");
  if (!brand.logoUrl) gaps.push("logo");
  if (!brand.documents.length) gaps.push("dokumen legal & portofolio");
  return gaps;
}

const CHECKS = 10;
export function nayaBrandCompleteness(brand: NayaBrandInput): number {
  const missing = nayaBrandGaps(brand).filter((gap) => !gap.endsWith("klaim tanpa bukti")).length;
  return Math.round(((CHECKS - missing) / CHECKS) * 100);
}

const between = (value: number, left: string, right: string) =>
  value <= 3 ? `cenderung ${left}` : value >= 7 ? `cenderung ${right}` : `seimbang antara ${left} dan ${right}`;

/**
 * The brand bible as Claude reads it: who the brand is, how it speaks, what it must and must not
 * say, the claims it may make, and how it looks. The same text goes to every worker.
 */
export function nayaBrandPrompt(brand: NayaBrandInput): string {
  const lines: string[] = [`PANDUAN BRAND: ${brand.name}`, "Kerjakan semua tulisan dan desain dalam tugas ini atas nama brand ini dan dengan gayanya."];
  const section = (title: string, rows: (string | false | undefined)[]) => {
    const kept = rows.filter(Boolean) as string[];
    if (kept.length) lines.push("", `## ${title}`, ...kept);
  };
  section("Identitas", [
    brand.legalName && `- Nama legal: ${brand.legalName} (pakai di sebutan pertama dokumen resmi)`,
    `- Nama merek: ${brand.name}`,
    brand.tagline && `- Tagline: ${brand.tagline}`,
    brand.positioning && `- Positioning: ${brand.positioning}`,
  ]);
  section("Gaya bahasa", [
    `- Nada: ${between(brand.toneFormal, "formal", "santai")}; ${between(brand.toneTechnical, "teknis", "awam")}; ${between(brand.toneWarm, "hangat", "lugas")}.`,
    `- Bahasa default: ${brand.language === "en" ? "English" : "Bahasa Indonesia"}.`,
    `- Sapaan ke klien: ${brand.address}.`,
    brand.sampleWriting && `- Contoh tulisan yang disukai (tiru suaranya, jangan salin isinya):\n<contoh>\n${brand.sampleWriting}\n</contoh>`,
  ]);
  section("Layanan & industri", [
    brand.services.length > 0 && `- Layanan: ${brand.services.join(", ")}.`,
    brand.industries.length > 0 && `- Industri yang dilayani: ${brand.industries.join(", ")}.`,
  ]);
  section("Kata wajib & dilarang", [
    ...brand.requiredWords.map((word) => `- WAJIB: ${word}`),
    ...brand.bannedWords.map((word) => `- DILARANG: ${word}`),
  ]);
  const allowed = brand.claims.filter((claim) => claim.status === "allowed");
  const perClient = brand.claims.filter((claim) => claim.status === "per_client");
  section("Klaim & angka", [
    ...allowed.map((claim) => `- Boleh dipakai: ${claim.claim}${claim.source ? ` (sumber: ${claim.source})` : ""}`),
    ...perClient.map((claim) => `- Hanya dengan izin tertulis klien: ${claim.claim}`),
    brand.claims.length > 0 && "- Jangan memakai angka, klaim, nama klien, atau testimoni di luar daftar \"Boleh dipakai\" di atas. Klaim yang belum ada buktinya tidak boleh dipakai.",
    brand.claims.length === 0 && "- Belum ada klaim yang disetujui: jangan menulis angka, klaim hasil, nama klien, atau testimoni.",
  ]);
  section("Aset visual (untuk desain, gambar, slide, dan halaman)", [
    brand.colors.length > 0 && `- Warna (utama dulu): ${brand.colors.join(", ")}`,
    brand.fonts && `- Font: ${brand.fonts}`,
    brand.logoUrl && `- Logo: ${brand.logoUrl}`,
    brand.visualNotes && `- Catatan visual: ${brand.visualNotes}`,
  ]);
  section("Dokumen & portofolio yang boleh dirujuk", brand.documents.map((doc) => `- ${doc.label}: ${doc.url}`));
  return lines.join("\n");
}

/** The line that ties a Naya task to a brand; workers read the id back to fetch the bible. */
export function nayaBrandMarker(brand: { id: string; name: string }): string {
  return `Brand: ${brand.name.replace(/[[\]\n]/g, " ")} [brand:${brand.id}]`;
}

const MARKER = /\[brand:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/i;

/** The brand a task names (its marker line), or null. */
export function nayaBrandIdIn(text: string | null | undefined): string | null {
  return text?.match(MARKER)?.[1]?.toLowerCase() ?? null;
}
