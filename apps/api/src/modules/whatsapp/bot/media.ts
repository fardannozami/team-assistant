import { downloadMediaMessage, normalizeMessageContent, type WAMessage } from "@whiskeysockets/baileys";
import { docxText } from "../../../lib/docx.js";
import { isPdf, MAX_IMAGE_BYTES, MAX_PDF_BYTES, saveImage, savePdf } from "../../../lib/media.js";
import type { SentDocument } from "../../naya/discussions.js";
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

const fileOf = (msg: WAMessage) => {
  const file = normalizeMessageContent(msg.message)?.documentMessage;
  return file && !file.mimetype?.startsWith("image/") ? file : null;
};

/** The caption of a file that is not an image; null when the message carries none. */
export function documentCaption(msg: WAMessage): string | null {
  const file = fileOf(msg);
  return file ? (file.caption ?? "").trim() : null;
}

/**
 * The PDF or Word file in a WhatsApp message: a PDF is stored for Claude to read whole, a Word file
 * is reduced to its text. What cannot be read comes back as `error`, for the person to hear.
 */
export async function inboundDocument(workspaceId: string, socket: Socket, msg: WAMessage): Promise<{ document: SentDocument } | { error: string }> {
  const file = fileOf(msg);
  const name = (file?.fileName ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "dokumen";
  const tooBig = { error: `Dokumen terlalu besar untuk Naya (maksimal ${MAX_PDF_BYTES / 1024 / 1024} MB).` };
  if (Number(file?.fileLength ?? 0) > MAX_PDF_BYTES) return tooBig;
  try {
    const bytes = await downloadMediaMessage(msg, "buffer", {}, { logger, reuploadRequest: socket.updateMediaMessage });
    if (bytes.byteLength > MAX_PDF_BYTES) return tooBig;
    if (isPdf(bytes)) return { document: { name, id: await savePdf(bytes) } };
    const text = docxText(bytes);
    if (text === null) return { error: "Naya hanya bisa membaca PDF dan Word (.docx). Simpan dokumennya sebagai PDF, lalu kirim lagi." };
    if (!text) return { error: "Tidak ada teks di file Word itu. Kalau isinya gambar, simpan sebagai PDF, lalu kirim lagi." };
    return { document: { name, text } };
  } catch (error) {
    logger.warn({ workspaceId, error }, "Failed to download an inbound document");
    return { error: "Dokumen gagal diunduh. Coba kirim ulang." };
  }
}
