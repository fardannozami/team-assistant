import { isLidUser, isPnUser, type WAMessage } from "@whiskeysockets/baileys";
import { getEmployeeByPhone, getRoleName } from "../../auth/index.js";
import { handleStandupMessage } from "../../standups/engine.js";
import { handleCheckinMessage } from "../../checkins/engine.js";
import { handleAdminMessage } from "../admin.js";
import { isJobKeyword, isNayaKeyword, jobLoginReply, nayaLoginReply } from "../../naya/login.js";
import { cekLakuReply, discussionMessageReply, diskusiReply, hasOpenIdea, isCekLakuKeyword, isDiskusiKeyword, isTugasKeyword, tugasReply } from "../../naya/wa-instruct.js";
import { documentCaption, inboundDocument, inboundImage } from "./media.js";
import { replyText } from "./send.js";
import { withAuditContext } from "../../../lib/audit-context.js";
import { loggableError } from "../../../lib/log-error.js";
import { logger, markProcessed, type BotState, type Socket } from "./state.js";

type Employee = NonNullable<Awaited<ReturnType<typeof getEmployeeByPhone>>>;

/** The sender's phone number, resolving WhatsApp LIDs where possible. */
async function senderPhone(workspaceId: string, socket: Socket, msg: WAMessage, from: string) {
  const altJid = (msg.key as any).remoteJidAlt ?? (msg.key as any).participantAlt;
  let phone = altJid ? String(altJid).replace(/@s\.whatsapp\.net$/, "") : from.replace(/@s\.whatsapp\.net$/, "");
  if (phone.includes("@lid") || String(from).endsWith("@lid")) {
    const lid = String(from).endsWith("@lid") ? from : phone;
    try {
      const resolved = await (socket as any).signalRepository?.lidMapping?.getPNForLID?.(lid);
      if (resolved) phone = String(resolved).replace(/@s\.whatsapp\.net$/, "");
    } catch (e) {
      logger.warn({ workspaceId, lid, error: e }, "Failed to resolve LID to PN");
    }
  }
  return String(phone).replace(/@lid$/, "").replace(/:\d+$/, "").trim();
}

/**
 * A file that is not an image is for Cek Laku only: with CEK LAKU as its caption, or sent while one is
 * open. Null for any other file, which the bot leaves alone and does not download.
 */
async function documentReply(state: BotState, socket: Socket, msg: WAMessage, employee: Employee, caption: string): Promise<string | null> {
  const opens = isCekLakuKeyword(caption);
  const other = isNayaKeyword(caption) || isJobKeyword(caption) || isTugasKeyword(caption) || isDiskusiKeyword(caption);
  if (!opens && (other || !(await hasOpenIdea(employee)))) return null;
  const read = await inboundDocument(state.workspaceId, socket, msg);
  if ("error" in read) return read.error;
  return opens ? cekLakuReply(employee, caption, [], read.document) : discussionMessageReply(employee, caption, [], read.document);
}

/** Tries each handler in turn for a registered employee; returns the reply. */
async function employeeReply(
  workspaceId: string,
  phone: string,
  body: string,
  employee: Employee,
  roleName: string | null,
  images: string[] = [],
): Promise<string | null> {
  // Imported lazily to avoid circular dependencies.
  const { handleAiMessage, isPendingConfirmationReply } = await import("../../ai/service.js");

  // A YES/NO to an AI action goes to the AI first, before an open
  // check-in or standup can take it as an answer.
  if (!images.length && isPendingConfirmationReply(workspaceId, phone, body)) {
    const aiReply = await handleAiMessage({ workspaceId, phone, body, employee, roleName });
    if (aiReply) return aiReply;
  }

  // A photo's caption can still answer an open check-in or standup; a bare photo cannot.
  if (body.trim()) {
    const checkinReply = await handleCheckinMessage({ employee, body });
    if (checkinReply) return checkinReply;

    const standupReply = await handleStandupMessage({ employee, body });
    if (standupReply) return standupReply;
  }

  // M7: AI agent is the last fallback for registered employees.
  const aiReply = await handleAiMessage({ workspaceId, phone, body, employee, roleName, images });
  if (aiReply) return aiReply;

  logger.info(
    // Never the text itself: logs are read by the ops agent too.
    { workspaceId, phone, length: body.length },
    "Employee message had no open standup session and no AI reply",
  );
  // Without AI nothing else understands free text; point to the keywords.
  // Stickers and reactions have no text: stay quiet for those.
  if (images.length) return "Gambar diterima, tapi asisten AI belum aktif untuk Anda, jadi Naya belum bisa membacanya.";
  return body.trim() ? "Pesan belum dikenali. Ketik BANTUAN untuk melihat perintah standup." : null;
}

export async function handleIncomingMessage(state: BotState, socket: Socket, msg: WAMessage) {
  const { workspaceId } = state;
  if (!msg.message || msg.key.fromMe) return;
  // Only 1:1 chats. In groups the sender's phone still resolves (via
  // participantAlt) but replies would go to the whole group; status
  // updates, broadcasts and newsletters aren't meant for the bot either.
  if (!isPnUser(msg.key.remoteJid ?? "") && !isLidUser(msg.key.remoteJid ?? "")) return;
  const id = msg.key.id;
  if (!id || !markProcessed(state, id)) return;

  const from = msg.key.remoteJid ?? "";
  const phone = await senderPhone(workspaceId, socket, msg, from);
  let body =
    msg.message.conversation ||
    msg.message.extendedTextMessage?.text ||
    "";

  try {
    const found = await getEmployeeByPhone(workspaceId, phone);
    // Deactivated employees are treated like unregistered numbers.
    const employee = found?.isActive ? found : null;
    const roleName = employee ? await getRoleName(employee.roleId) : null;

    // A photo for Naya: its caption is the message. Only employees' photos are downloaded.
    const image = employee ? await inboundImage(workspaceId, socket, msg) : null;
    if (image?.error) {
      await replyText(workspaceId, from, image.error);
      return;
    }
    if (image) body = image.caption;
    const images = image?.imageId ? [image.imageId] : [];

    if (!found) {
      logger.warn({ workspaceId, phone }, "Incoming message from unknown number");
    } else if (!employee) {
      logger.info({ workspaceId, phone }, "Incoming message from inactive employee");
    }

    const caption = employee ? documentCaption(msg) : null;
    const reply = await withAuditContext({ source: "whatsapp", employeeId: employee?.id }, async () =>
      employee && caption !== null ? documentReply(state, socket, msg, employee, caption) :
      (employee && isNayaKeyword(body) ? await nayaLoginReply(employee) : null) ??
      (employee && isJobKeyword(body) ? await jobLoginReply(employee) : null) ??
      (employee && isTugasKeyword(body) ? await tugasReply(employee, body, images) : null) ??
      (employee && isDiskusiKeyword(body) ? await diskusiReply(employee, body, images) : null) ??
      (employee && isCekLakuKeyword(body) ? await cekLakuReply(employee, body, images) : null) ??
      // An open discussion takes the message ("" = Naya answers in a moment).
      (employee && (body.trim() || images.length) ? await discussionMessageReply(employee, body, images) : null) ??
      // Admin commands are text; a photo goes on to the assistant.
      (images.length ? null : await handleAdminMessage({ workspaceId, phone, body, employee, roleName })) ??
      (employee ? await employeeReply(workspaceId, phone, body, employee, roleName, images) : null),
    );
    if (reply) {
      await replyText(workspaceId, from, reply);
      return;
    }
    if (reply === "") {
      await socket.sendPresenceUpdate("composing", from).catch(() => undefined);
      return;
    }
    if (!employee) logger.info({ workspaceId, phone, length: body.length }, "Incoming message");
  } catch (error) {
    logger.error({ workspaceId, phone, length: body.length, error: loggableError(error) }, "Failed to handle incoming message");
  }
}
