// Photos on Naya's cards travel inside the text: "[gambar:<id>]" names an image in the API's media
// store (apps/api/src/lib/media.ts). The card body, a feedback note or a retry answer carries the
// markers to Hermes as is; claude-worker shows the agent those images, and Naya's pages draw them.

export const NAYA_IMAGE_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:png|jpg|webp|gif)/;
const MARKER = new RegExp(`\\[gambar:(${NAYA_IMAGE_ID.source})\\]`, "g");

/** Images one card, note or message may carry: each costs the agent tokens. */
export const NAYA_IMAGE_MAX = 5;

/** The ids the text names, in order, each once. */
export function imageIdsIn(text: string): string[] {
  return [...new Set([...text.matchAll(MARKER)].map((match) => match[1]!))];
}

/** The text without its markers (and the "Gambar terlampir:" line they sat on). */
export function withoutImageMarkers(text: string): string {
  return text
    .replace(MARKER, "")
    .replace(/^\s*Gambar terlampir:\s*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The text with a line naming its images; unchanged without any. */
export function withImageMarkers(text: string, ids: string[]): string {
  const own = ids.filter((id) => NAYA_IMAGE_ID.test(id)).slice(0, NAYA_IMAGE_MAX);
  if (!own.length) return text;
  const line = `Gambar terlampir: ${own.map((id) => `[gambar:${id}]`).join(" ")}`;
  return text.trim() ? `${text.trimEnd()}\n\n${line}` : line;
}
