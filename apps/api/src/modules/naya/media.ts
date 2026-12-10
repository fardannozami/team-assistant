import { Hono, type Context } from "hono";
import { requireInternalOrRole, requireRole } from "../auth/index.js";
import { HttpError } from "../../lib/http-error.js";
import { isImageId, loadImage, MAX_IMAGE_BYTES, saveImage } from "../../lib/media.js";
import { isOperatorWorkspace } from "../../lib/operator.js";
import { getActorRole, getWorkspaceId } from "../../lib/tenant.js";

// Images attached on Naya's pages (an instruction, feedback, an answer to a blocked card): the page
// uploads each one here and puts the returned "[gambar:<id>]" in its text. claude-worker fetches them
// back with the internal token to show the agent; people fetch them to see them on the card.

export const mediaApi = new Hono();

const DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+=*)$/;

/** Hermes' cards belong to the operator workspace; the worker (internal token) may read any. */
const operatorOrWorker = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (getActorRole(c) !== "internal" && !isOperatorWorkspace(getWorkspaceId(c))) {
    throw new HttpError(403, "Tim AI di server ini hanya untuk workspace pengelolanya.");
  }
  await next();
};

mediaApi.post("/", requireRole(), operatorOrWorker, async (c) => {
  const body = await c.req.json<{ dataUrl?: unknown }>().catch(() => ({}) as { dataUrl?: unknown });
  const match = typeof body.dataUrl === "string" && body.dataUrl.length <= Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 100 ? DATA_URL.exec(body.dataUrl) : null;
  if (!match) throw new HttpError(400, `Kirim satu gambar PNG, JPEG, WebP, atau GIF (maksimal ${MAX_IMAGE_BYTES / 1024 / 1024} MB).`);
  let id: string;
  try {
    id = await saveImage(Buffer.from(match[2]!, "base64"));
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  return c.json({ id, marker: `[gambar:${id}]` }, 201);
});

mediaApi.get("/:id", requireInternalOrRole(), operatorOrWorker, async (c) => {
  const id = c.req.param("id");
  const image = isImageId(id) ? await loadImage(id) : null;
  if (!image) throw new HttpError(404, "Gambar tidak ditemukan (mungkin sudah dihapus setelah 90 hari).");
  return new Response(Buffer.from(image.data, "base64"), {
    headers: {
      "content-type": image.mediaType,
      "cache-control": "private, max-age=86400, immutable",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
});
