import { z } from "zod";

// Job Analyzer in Naya: a PM (or Owner/Admin) puts in a freelance job post (link, page text,
// screenshots, or the fields by hand); job-worker has Claude Code score it, decide APPLY, CONSIDER
// or SKIP and draft a proposal. The proposals are then tracked here (status, format, A/B results).

export const NAYA_JOB_STATUSES = ["queued", "running", "done", "failed"] as const;
export type NayaJobStatus = (typeof NAYA_JOB_STATUSES)[number];

/** Where a proposal stands with the client, in the order it usually goes. */
export const NAYA_PROPOSAL_STATUSES = ["Draft", "Sent", "Viewed", "Interview", "Hired", "Rejected / Ghosted"] as const;
export type NayaProposalStatus = (typeof NAYA_PROPOSAL_STATUSES)[number];

/** The proposal templates compared in the A/B results; any other name is a custom format. */
export const NAYA_PROPOSAL_FORMATS = ["Format A - Problem-First", "Format B - Portfolio-Led", "Format C - Direct Solution"] as const;

export const NAYA_JOB_DECISIONS = ["APPLY", "CONSIDER", "SKIP"] as const;
export const NAYA_JOB_CHANCES = ["rendah", "sedang", "tinggi"] as const;

/**
 * 1: analysis only; 2: analysis and a proposal (only for APPLY or CONSIDER); 3: as 2, plus the
 * chance of winning and what raises or lowers it.
 */
export const NAYA_JOB_GOALS = [1, 2, 3] as const;

/** The parts of a job post a screenshot can show, each read for its own fields. */
export const NAYA_JOB_SECTIONS = ["job", "jobInfo", "client", "competition"] as const;
export type NayaJobSection = (typeof NAYA_JOB_SECTIONS)[number];

export const NAYA_JOB_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
/** Per screenshot, decoded. Claude reads up to about 5 MB; crops are far smaller. */
export const NAYA_JOB_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

/** 80+ priority, 65–79 worth it, 50–64 needs a closer look, under 50 skip. */
export function nayaJobCategory(score: number): "Prioritas" | "Layak" | "Investigasi" | "Lewati" {
  return score >= 80 ? "Prioritas" : score >= 65 ? "Layak" : score >= 50 ? "Investigasi" : "Lewati";
}

const short = (max: number) => z.string().trim().max(max).optional();

/** The job post as fields. Unknown ones stay empty, and the analysis calls them unknown instead of guessing. */
export const nayaJobFieldsSchema = z.object({
  title: short(300),
  desc: short(20_000),
  budgetType: z.enum(["", "Hourly", "Fixed price"]).optional(),
  budget: short(100),
  duration: short(100),
  level: short(100),
  payVerified: z.enum(["", "Ya", "Tidak"]).optional(),
  spent: short(100),
  hireRate: short(50),
  rating: short(50),
  posted: short(50),
  location: short(100),
  clientNote: short(1000),
  proposals: short(50),
  interviewing: short(50),
  invites: short(50),
  lastViewed: short(100),
  postedAgo: short(100),
});
export type NayaJobFields = z.infer<typeof nayaJobFieldsSchema>;
export const NAYA_JOB_FIELDS = Object.keys(nayaJobFieldsSchema.shape) as (keyof NayaJobFields)[];

const dataUrl = z
  .string()
  .max(Math.ceil((NAYA_JOB_IMAGE_MAX_BYTES * 4) / 3) + 100, "Screenshot lebih dari 3 MB.")
  .regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/, "Screenshot harus PNG, JPEG, WebP atau GIF.");

/** A job post to analyze: any mix of a link, the page's text, screenshots and fields filled in by hand. */
export const nayaJobSchema = z
  .object({
    platform: z.string().trim().min(1).max(60).default("Upwork"),
    jobUrl: z.string().trim().max(2000).regex(/^https?:\/\/\S+$/i, "Link harus diawali http:// atau https://").optional().or(z.literal("")),
    pageText: z.string().trim().max(30_000).optional(),
    fields: nayaJobFieldsSchema.default({}),
    extra: z.string().trim().max(5000).optional(),
    goal: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
    images: z.array(z.object({ section: z.enum(NAYA_JOB_SECTIONS), dataUrl })).max(NAYA_JOB_SECTIONS.length).default([]),
  })
  .refine(
    (job) => Boolean(job.jobUrl || job.pageText || job.fields.title || job.fields.desc || job.images.length),
    "Isi link, teks halaman, screenshot, atau minimal judul/deskripsi job.",
  )
  .refine((job) => new Set(job.images.map((image) => image.section)).size === job.images.length, "Satu screenshot per bagian.");
export type NayaJobInput = z.infer<typeof nayaJobSchema>;

/** What a PM changes after the analysis: the proposal they actually sent and how it went. */
export const nayaJobUpdateSchema = z
  .object({
    proposalStatus: z.enum(NAYA_PROPOSAL_STATUSES).optional(),
    proposalFormat: z.string().trim().max(100).nullable().optional(),
    proposalText: z.string().trim().max(10_000).nullable().optional(),
    sentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal kirim tidak valid.").nullable().optional(),
    tag: z.string().trim().max(60).nullable().optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), "Tidak ada yang diubah.");

const criterion = z.object({
  name: z.string().trim().min(1).max(80),
  score: z.number().int().min(0).max(100),
  max: z.number().int().min(1).max(100),
  reason: z.string().trim().max(600),
});

/** What job-worker reports when an analysis ends. */
export const nayaJobFinishSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("done"),
    /** The fields Claude read from the link, page text and screenshots (what the PM typed wins). */
    fields: nayaJobFieldsSchema.default({}),
    platform: z.string().trim().max(60).optional(),
    score: z.number().int().min(0).max(100),
    criteria: z.array(criterion).max(10),
    decision: z.enum(NAYA_JOB_DECISIONS),
    winChance: z.enum(NAYA_JOB_CHANCES).nullable().optional(),
    redFlags: z.array(z.string().trim().max(300)).max(15).default([]),
    questions: z.array(z.string().trim().max(400)).max(10).default([]),
    analysis: z.string().trim().max(20_000),
    proposal: z.string().trim().max(10_000).nullable().optional(),
    /** Why the link could not be read, when it could not (the rest of the input still counts). */
    sourceNote: z.string().trim().max(500).optional(),
  }),
  z.object({ status: z.literal("failed"), error: z.string().max(2000) }),
]);
export type NayaJobFinish = z.infer<typeof nayaJobFinishSchema>;

/** Per workspace: who the proposals are written for (profile, rate, portfolio) and the house rules. */
export const nayaJobSettingsSchema = z
  .object({
    profile: z.string().trim().max(8000).optional(),
    proposalRules: z.string().trim().max(5000).optional(),
  })
  .refine((settings) => settings.profile !== undefined || settings.proposalRules !== undefined, "Tidak ada yang diubah.");

/** One record of the standalone Job Analyzer page's export (its localStorage database), to bring old proposals in. */
export const nayaJobImportSchema = z.object({
  proposals: z
    .array(
      z
        .object({
          id: z.string().trim().min(1).max(100),
          createdAt: z.string().max(40).optional(),
          sentDate: z.string().max(40).optional().nullable(),
          status: z.string().max(40).optional(),
          format: z.string().max(100).optional(),
          title: z.string().max(300).optional(),
          platform: z.string().max(60).optional(),
          proposalText: z.string().max(10_000).optional(),
          fields: z.record(z.string(), z.unknown()).optional(),
          score: z
            .object({
              total: z.number().optional(),
              redFlags: z.array(z.string()).optional(),
              details: z.array(z.object({ name: z.string(), score: z.number(), max: z.number(), reason: z.string().optional() }).passthrough()).optional(),
            })
            .passthrough()
            .optional(),
        })
        .passthrough(),
    )
    .min(1, "File tidak berisi proposal.")
    .max(1000, "Maksimal 1000 proposal sekali impor."),
});
