import { z } from "zod";

// Cek Laku in Naya: an idea and its target market go to a simulated marketing council (the
// marketing-council skill, run by Claude Code on the host: claude-worker/discuss.py), which says how
// likely the idea is to sell, where the advisors disagree, and what to test first.

export const NAYA_IDEA_STATUSES = ["queued", "running", "done", "failed"] as const;
export type NayaIdeaStatus = (typeof NAYA_IDEA_STATUSES)[number];

export const NAYA_IDEA_MAX = 4000;
export const NAYA_IDEA_TARGET_MAX = 1000;

export const NAYA_IDEA_VERDICTS = ["LAKU", "VALIDASI", "SULIT"] as const;
export type NayaIdeaVerdict = (typeof NAYA_IDEA_VERDICTS)[number];

/** 70+ likely to sell, 45–69 validate first, under 45 hard to sell (the same bands as in discuss.py). */
export function nayaIdeaVerdict(score: number): NayaIdeaVerdict {
  return score >= 70 ? "LAKU" : score >= 45 ? "VALIDASI" : "SULIT";
}

export const nayaIdeaSchema = z.object({
  idea: z.string().trim().min(10, "Jelaskan idenya minimal 10 karakter.").max(NAYA_IDEA_MAX, "Ide terlalu panjang."),
  target: z.string().trim().min(3, "Isi target market.").max(NAYA_IDEA_TARGET_MAX, "Target market terlalu panjang."),
});
export type NayaIdeaInput = z.infer<typeof nayaIdeaSchema>;

/** One aspect of the score: demand, difference, payment, margin or reach (names and weights in discuss.py). */
const criterion = z.object({
  name: z.string().trim().min(1).max(80),
  score: z.number().int().min(0).max(100),
  max: z.number().int().min(1).max(100),
  reason: z.string().trim().max(600),
  /** So weak that the other aspects cannot make up for it: the total is held at 44. */
  fatal: z.boolean().default(false),
});
export type NayaIdeaCriterion = z.infer<typeof criterion>;

/** What the host reports when a check ends. */
export const nayaIdeaAnswerSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("done"),
    /** The criteria added up, held at 44 when one of them is fatal. */
    score: z.number().int().min(0).max(100),
    criteria: z.array(criterion).max(10).default([]),
    summary: z.string().trim().min(1).max(2000),
    advisors: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
    /** The council session, in Markdown. */
    report: z.string().trim().min(1).max(60_000),
  }),
  z.object({ status: z.literal("failed"), error: z.string().max(2000) }),
]);
