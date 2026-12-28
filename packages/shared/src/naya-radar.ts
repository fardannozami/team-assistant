import { z } from "zod";

// Remote Job Radar in Naya: remote UI/UX and developer openings pulled from free public job APIs (no
// key, no paid aggregator, never Upwork). The openings are shared by every workspace; what a team does
// with one (bookmarked, applied through the external link) is per workspace, so two people on the same
// team never apply twice.

/** What the radar keeps: everything else a source lists is left out when it is fetched. */
export const NAYA_RADAR_CATEGORIES = ["uiux", "developer"] as const;
export type NayaRadarCategory = (typeof NAYA_RADAR_CATEGORIES)[number];

/** The team's two marks on an opening; independent of each other. */
export const NAYA_RADAR_MARKS = ["saved", "applied"] as const;
export type NayaRadarMark = (typeof NAYA_RADAR_MARKS)[number];

/** List filters: `all` is every active opening; a mark shows the marked ones, inactive ones included. */
export const NAYA_RADAR_CATEGORY_FILTERS = ["all", ...NAYA_RADAR_CATEGORIES] as const;
export const NAYA_RADAR_MARK_FILTERS = ["all", ...NAYA_RADAR_MARKS] as const;
export type NayaRadarCategoryFilter = (typeof NAYA_RADAR_CATEGORY_FILTERS)[number];
export type NayaRadarMarkFilter = (typeof NAYA_RADAR_MARK_FILTERS)[number];

/** A team note on an opening, in characters. */
export const NAYA_RADAR_NOTE_MAX = 1000;
/** Openings per page of the list. */
export const NAYA_RADAR_PAGE_DEFAULT = 30;
export const NAYA_RADAR_PAGE_MAX = 100;
/** A manual "Segarkan" waits this long after the last sync, so the public APIs are never spammed. */
export const NAYA_RADAR_REFRESH_COOLDOWN_MS = 5 * 60_000;

/**
 * PUT /naya/radar/:id/mark. Each field is optional and only what is sent changes; an empty note is no
 * note. The workspace's row goes away once nothing is left on it (neither mark, no note).
 */
export const nayaRadarMarkSchema = z
  .object({
    saved: z.boolean().optional(),
    applied: z.boolean().optional(),
    note: z.string().trim().max(NAYA_RADAR_NOTE_MAX, `Catatan maksimal ${NAYA_RADAR_NOTE_MAX} karakter`).nullable().optional(),
  })
  .strict()
  .refine((input) => input.saved !== undefined || input.applied !== undefined || input.note !== undefined, { message: "Kirim saved, applied, atau note" });
export type NayaRadarMarkInput = z.infer<typeof nayaRadarMarkSchema>;
