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

/** 70+ likely to sell, 45–69 validate first, under 45 hard to sell. The council is told the same bands. */
export function nayaIdeaVerdict(score: number): NayaIdeaVerdict {
  return score >= 70 ? "LAKU" : score >= 45 ? "VALIDASI" : "SULIT";
}

export const nayaIdeaSchema = z.object({
  idea: z.string().trim().min(10, "Jelaskan idenya minimal 10 karakter.").max(NAYA_IDEA_MAX, "Ide terlalu panjang."),
  target: z.string().trim().min(3, "Isi target market.").max(NAYA_IDEA_TARGET_MAX, "Target market terlalu panjang."),
});
export type NayaIdeaInput = z.infer<typeof nayaIdeaSchema>;

/** What the host reports when a check ends. */
export const nayaIdeaAnswerSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("done"),
    score: z.number().int().min(0).max(100),
    summary: z.string().trim().min(1).max(2000),
    advisors: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
    /** The council session, in Markdown. */
    report: z.string().trim().min(1).max(60_000),
  }),
  z.object({ status: z.literal("failed"), error: z.string().max(2000) }),
]);
