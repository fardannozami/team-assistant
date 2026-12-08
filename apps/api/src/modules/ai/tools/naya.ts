import { NAYA_CONTENT_KINDS, nayaSees, nayaVideoSchema, type NayaContentKind } from "@repo/shared";
import { appUrl, createLoginLink, HANDOVER_LINK_TTL_MS } from "../../auth/login-links.js";
import type { EmployeeRef } from "../../naya/accounts.js";
import { pickBrand } from "../../naya/discussions.js";
import { createInstruction } from "../../naya/instruct.js";
import { cardPath } from "../../naya/notify.js";
import { queueContent } from "../../naya/videos.js";
import { brandsOf, instructorFor, nayaAccountOf } from "../../naya/wa-instruct.js";
import type { ToolSpec } from "../client.js";
import { text, TOOL_DESCRIPTIONS, toolSpec, type PrepareHandler, type ToolContext, type ToolHandler } from "./shared.js";

// Handing a chat over to Naya, the AI team: a card on its Kanban (as TUGAS LANGSUNG does) or a
// piece of content on its Konten page. Access follows the member's Naya account, not their
// employee role: instruct for a card (Owner, Admin, PM), the Konten page for content (Owner, Admin).

export const NAYA_TOOL_NAMES = new Set(["send_naya_task", "create_naya_content"]);

const KIND_LABEL: Record<NayaContentKind, string> = { post: "Post sosmed (gambar)", blog: "Artikel blog", reel: "Reel (video)" };
/** Room left in a card's details for the brand marker createInstruction adds. */
const BODY_MAX = 3500;
const PREVIEW_CHARS = 600;
const NOT_ACTIVE = "Tim AI Naya belum aktif di workspace ini.";
const CONTENT_ONLY = "Pembuatan konten di Naya hanya untuk Owner dan Admin.";

export const NAYA_SPECS: ToolSpec[] = [
  toolSpec(
    "send_naya_task",
    `Send work to Naya, the AI team, as a card on its Kanban board (an instruction its agents carry out). Use when the user asks to turn the chat into a task ("jadikan tugas", "kirim TUGAS", "masukin ke kanban"). Write the title and details yourself from the conversation so the agents need nothing else. Owner/Admin/PM only. ${TOOL_DESCRIPTIONS.mutating}`,
    {
      type: "object",
      properties: {
        title: { type: "string", description: "Short imperative title, max 200 characters." },
        details: {
          type: "string",
          description: `The full brief from the conversation: goal, audience, platform, the agreed draft or outline, constraints. Max ${BODY_MAX} characters.`,
        },
        brand: { type: "string", description: "Brand Bible name if the user named one; \"tanpa\" for none; omit for the default brand." },
      },
      required: ["title", "details"],
    },
  ),
  toolSpec(
    "create_naya_content",
    `Queue a piece of content on Naya's Konten page, made by the AI: "post" (one designed social media image with caption and hashtags; use it for an Instagram post or carousel idea), "blog" (an article) or "reel" (a short video). Write the topic and notes from the conversation. Owner/Admin only. ${TOOL_DESCRIPTIONS.mutating}`,
    {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...NAYA_CONTENT_KINDS] },
        topic: { type: "string", description: "What the content is about, max 500 characters." },
        notes: { type: "string", description: "Angle, audience, hook, slide or scene outline, call to action; max 1000 characters." },
        duration_sec: { type: "integer", enum: [15, 30, 60], description: "Reel length; default 30." },
        voiceover: { type: "boolean", description: "Reel with a voiceover (default true); false for text only." },
        brand: { type: "string", description: "Brand Bible name if the user named one; \"tanpa\" for none; omit for the default brand." },
      },
      required: ["kind", "topic"],
    },
  ),
];

function employeeRef(ctx: ToolContext): EmployeeRef {
  const { id, name, phone, userId, lead } = ctx.employee;
  return { id, workspaceId: ctx.workspaceId, name, phone, userId: userId ?? null, lead };
}

/** The brand an instruction or content names; the default one when none is named. */
async function brandFor(workspaceId: string, named: unknown): Promise<{ id?: string; name: string } | { error: string }> {
  const brands = await brandsOf(workspaceId);
  const value = text(named);
  const picked = pickBrand(brands, value ? value.replace(/^#/, "") : undefined);
  if (picked.error) return { error: picked.error };
  const id = picked.brandId === undefined ? brands.find((brand) => brand.isDefault)?.id : (picked.brandId ?? undefined);
  return { id, name: brands.find((brand) => brand.id === id)?.name ?? "tanpa brand" };
}

const preview = (value: string) => (value.length > PREVIEW_CHARS ? `${value.slice(0, PREVIEW_CHARS).trimEnd()}…` : value);

/** The member's Naya account when it may make content, or why not. */
async function contentMaker(ctx: ToolContext) {
  if (!appUrl("naya")) return NOT_ACTIVE;
  const who = await nayaAccountOf(employeeRef(ctx));
  if (typeof who === "string") return who;
  return nayaSees(who.role, "videos") ? who : CONTENT_ONLY;
}

export const PREPARE_NAYA_TOOLS: Record<string, PrepareHandler> = {
  async send_naya_task(args, ctx) {
    if (!appUrl("naya")) return { ok: false, error: NOT_ACTIVE };
    const who = await instructorFor(employeeRef(ctx));
    if (typeof who === "string") return { ok: false, error: who };
    const title = text(args?.title);
    const body = text(args?.details);
    if (!title) return { ok: false, error: "Judul tugas belum ada." };
    if (title.length > 200) return { ok: false, error: "Judul maksimal 200 karakter; persingkat." };
    if (body.length > BODY_MAX) return { ok: false, error: `Detail maksimal ${BODY_MAX} karakter; ringkas.` };
    const brand = await brandFor(ctx.workspaceId, args?.brand);
    if ("error" in brand) return { ok: false, error: brand.error };
    return {
      ok: true,
      args: { title, body, brandId: brand.id ?? null },
      summary: [`Kirim tugas ini ke tim AI Naya (Kanban)?`, `*${title}*`, `Brand: ${brand.name}`, ...(body ? ["", preview(body)] : [])].join("\n"),
    };
  },

  async create_naya_content(args, ctx) {
    const who = await contentMaker(ctx);
    if (typeof who === "string") return { ok: false, error: who };
    const brand = await brandFor(ctx.workspaceId, args?.brand);
    if ("error" in brand) return { ok: false, error: brand.error };
    const parsed = nayaVideoSchema.safeParse({
      kind: text(args?.kind) || undefined,
      topic: text(args?.topic),
      notes: text(args?.notes) || undefined,
      durationSec: args?.duration_sec ?? undefined,
      voiceover: typeof args?.voiceover === "boolean" ? args.voiceover : undefined,
      brandId: brand.id,
    });
    if (!parsed.success) return { ok: false, error: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") };
    const input = parsed.data;
    const reel = input.kind === "reel" ? [`Durasi: ${input.durationSec} detik, ${input.voiceover ? "dengan suara" : "tanpa suara"}`] : [];
    return {
      ok: true,
      args: input,
      summary: [
        `Buat konten di Naya: ${KIND_LABEL[input.kind]}?`,
        `Topik: ${input.topic}`,
        ...reel,
        `Brand: ${brand.name}`,
        ...(input.notes ? ["", preview(input.notes)] : []),
      ].join("\n"),
    };
  },
};

// Run after a YES: access is checked again, since the role may have changed meanwhile.
export const NAYA_TOOLS: Record<string, ToolHandler> = {
  async send_naya_task(args, ctx) {
    const who = await instructorFor(employeeRef(ctx));
    if (typeof who === "string") return { ok: false, error: who };
    const card = await createInstruction(
      ctx.workspaceId,
      { title: args.title, body: args.body || undefined, pic: "auto", brandId: args.brandId ?? undefined },
      { id: who.userId, name: who.name, role: who.role },
      "whatsapp",
    );
    const link = await createLoginLink(who.userId, "naya", HANDOVER_LINK_TTL_MS, cardPath(card.board, card.id));
    return {
      ok: true,
      data: [
        "Tugas terkirim ke tim AI Naya ✅",
        `"${args.title}"`,
        "",
        "Naya akan mengabari Anda di sini saat AI selesai dan saat hasilnya disetujui.",
        "",
        "Pantau kartunya:",
        link,
        "Link hanya untuk Anda, sekali pakai, berlaku 12 jam; setelah itu ketik NAYA untuk link baru.",
      ].join("\n"),
    };
  },

  async create_naya_content(args, ctx) {
    const who = await contentMaker(ctx);
    if (typeof who === "string") return { ok: false, error: who };
    await queueContent(ctx.workspaceId, args, who.userId);
    const link = await createLoginLink(who.userId, "naya", HANDOVER_LINK_TTL_MS, "/content");
    return {
      ok: true,
      data: [
        `${KIND_LABEL[args.kind as NayaContentKind] ?? "Konten"} masuk antrean Konten ✅`,
        `"${args.topic}"`,
        "",
        "AI membuatnya dalam beberapa menit. Lihat hasilnya di halaman Konten:",
        link,
        "Link hanya untuk Anda, sekali pakai, berlaku 12 jam; setelah itu ketik NAYA untuk link baru.",
      ].join("\n"),
    };
  },
};
