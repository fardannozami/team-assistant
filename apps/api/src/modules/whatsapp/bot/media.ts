import { downloadMediaMessage, normalizeMessageContent, type WAMessage } from "@whiskeysockets/baileys";
import { MAX_IMAGE_BYTES, saveImage } from "../../../lib/media.js";
import { logger, type Socket } from "./state.js";

export type InboundImage = { caption: string; imageId?: string; error?: string };

/**
 * A photo (or an image sent as a document) in a WhatsApp message, stored for Naya to look at, with
 * its caption. Null when the message carries no image. A failed download comes back as `error`,
 * so the person hears it instead of the photo vanishing.
 */
export async function inboundImage(workspaceId: string, socket: Socket, msg: WAMessage): Promise<InboundImage | null> {
  const content = normalizeMessageContent(msg.message);
  const media = content?.imageMessage ?? (content?.documentMessage?.mimetype?.startsWith("image/") ? content.documentMessage : null);
  if (!media) return null;
  const caption = (media.caption ?? "").trim();
  if (Number(media.fileLength ?? 0) > MAX_IMAGE_BYTES) {
    return { caption, error: `Gambar terlalu besar untuk Naya (maksimal ${MAX_IMAGE_BYTES / 1024 / 1024} MB).` };
  }
  try {
    const bytes = await downloadMediaMessage(msg, "buffer", {}, { logger, reuploadRequest: socket.updateMediaMessage });
    return { caption, imageId: await saveImage(bytes) };
  } catch (error) {
    logger.warn({ workspaceId, error }, "Failed to download an inbound image");
    return { caption, error: error instanceof Error && /Gambar|Format/.test(error.message) ? error.message : "Gambar gagal diunduh. Coba kirim ulang." };
  }
}
