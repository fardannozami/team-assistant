import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { NAYA_IMAGE_ID } from "@repo/shared";

// Images people send Naya (WhatsApp photos, attachments on cards and feedback). The bytes live on
// disk under an id; messages and cards keep only the id ("[gambar:<id>]" in a card's text, see
// @repo/shared naya-images), and whoever hands them to a model loads them back as base64. Files
// older than a quarter are pruned: a card is reviewed and reworked well within that.
// PDFs for a CEK LAKU are kept the same way, under ids of their own that no card accepts.

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
/** Claude reads up to about 5 MB per image; WhatsApp photos are far smaller. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Images handed to a model in one turn, newest first: each costs tokens. */
export const MAX_TURN_IMAGES = 5;
/** With two of these and a few photos a turn stays under the 32 MB Claude takes in one request. */
export const MAX_PDF_BYTES = 8 * 1024 * 1024;
/** PDFs handed to a model in one turn, newest first: each page costs about 1,500 tokens. */
export const MAX_TURN_PDFS = 2;
const KEEP_MS = 90 * 24 * 60 * 60_000;
const PRUNE_EVERY_MS = 6 * 60 * 60_000;

const EXTENSIONS: Record<ImageType, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const ID = new RegExp(`^${NAYA_IMAGE_ID.source}$`);

const PDF_ID = /^[0-9a-f-]{36}\.pdf$/;

export type StoredImage = { id: string; mediaType: ImageType; data: string };

const mediaDir = () => resolve(process.env.NAYA_MEDIA_DIR ?? "./data/media");

/** The image type its first bytes show; null for anything else, whatever the sender claimed. */
export function sniffImage(bytes: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  return null;
}

export const isImageId = (id: unknown): id is string => typeof id === "string" && ID.test(id);

/** Stores an image and returns its id. Throws for something that is not an image, or too big. */
export async function saveImage(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error(`Gambar terlalu besar (maksimal ${MAX_IMAGE_BYTES / 1024 / 1024} MB).`);
  const type = sniffImage(bytes);
  if (!type) throw new Error("Format gambar tidak didukung (PNG, JPEG, WebP, atau GIF).");
  const id = `${randomUUID()}.${EXTENSIONS[type]}`;
  await mkdir(mediaDir(), { recursive: true });
  await Bun.write(join(mediaDir(), id), bytes);
  void pruneOld();
  return id;
}

/** An image as base64, or null when it is gone (pruned) or the id is not one of ours. */
export async function loadImage(id: string): Promise<StoredImage | null> {
  if (!isImageId(id)) return null;
  const file = Bun.file(join(mediaDir(), id));
  if (!(await file.exists())) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mediaType = sniffImage(bytes);
  return mediaType ? { id, mediaType, data: Buffer.from(bytes).toString("base64") } : null;
}

/** The images that still exist, in order. */
export async function loadImages(ids: string[]): Promise<StoredImage[]> {
  return (await Promise.all(ids.map(loadImage))).filter((image): image is StoredImage => image !== null);
}

/** Whether these are the bytes of a PDF; its header may follow a little junk. */
export const isPdf = (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-");

/** Stores a PDF and returns its id. */
export async function savePdf(bytes: Uint8Array): Promise<string> {
  const id = `${randomUUID()}.pdf`;
  await mkdir(mediaDir(), { recursive: true });
  await Bun.write(join(mediaDir(), id), bytes);
  void pruneOld();
  return id;
}

/** A PDF as base64, or null when it is gone (pruned) or the id is not one of ours. */
export async function loadPdf(id: string): Promise<string | null> {
  if (!PDF_ID.test(id)) return null;
  const file = Bun.file(join(mediaDir(), id));
  return (await file.exists()) ? Buffer.from(await file.arrayBuffer()).toString("base64") : null;
}

export const dataUrl = (image: StoredImage) => `data:${image.mediaType};base64,${image.data}`;

let lastPrune = 0;
async function pruneOld(now = Date.now()) {
  if (now - lastPrune < PRUNE_EVERY_MS) return;
  lastPrune = now;
  try {
    for (const name of await readdir(mediaDir())) {
      if (!ID.test(name) && !PDF_ID.test(name)) continue;
      const path = join(mediaDir(), name);
      if (now - (await stat(path)).mtimeMs > KEEP_MS) await rm(path, { force: true });
    }
  } catch {
    // Pruning is housekeeping: the next save tries again.
  }
}
