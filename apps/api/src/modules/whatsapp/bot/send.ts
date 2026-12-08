import { bots, logger } from "./state.js";

// Replies "type" for a while before sending so the bot feels less instant.
const TYPING_MIN_MS = 1_000;
const TYPING_MAX_MS = 4_000;
const TYPING_MS_PER_CHAR = 25;

function typingDelay(text: string) {
  const jitter = Math.random() * 500;
  return Math.min(TYPING_MAX_MS, TYPING_MIN_MS + text.length * TYPING_MS_PER_CHAR + jitter);
}

// Every message out of one workspace's bot waits its turn: a burst (standup
// prompts to the whole team) from one number is what gets numbers banned.
// Sends queue up; none is dropped.
const SEND_JITTER_MS = 500;
const nextSlot = new Map<string, number>();

/** WHATSAPP_SEND_GAP_MS, 1 s when unset; 0 turns pacing off (tests). Read per send so tests can set it. */
function sendGapMs() {
  const configured = Number(process.env.WHATSAPP_SEND_GAP_MS);
  return process.env.WHATSAPP_SEND_GAP_MS && Number.isFinite(configured) ? configured : 1_000;
}

async function waitTurn(workspaceId: string) {
  const gap = sendGapMs();
  if (gap <= 0) return;
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(workspaceId) ?? 0);
  nextSlot.set(workspaceId, at + gap + Math.random() * SEND_JITTER_MS);
  if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
}

// Reply to an incoming message: show "typing…", wait, then send.
export async function replyText(workspaceId: string, jid: string, text: string) {
  const socket = bots.get(workspaceId)?.sock;
  try {
    await socket?.presenceSubscribe(jid);
    await socket?.sendPresenceUpdate("composing", jid);
  } catch (error) {
    // Presence is cosmetic; never block the reply on it.
    logger.warn({ workspaceId, jid, error }, "Failed to send typing presence");
  }
  await new Promise((resolve) => setTimeout(resolve, typingDelay(text)));
  try {
    await socket?.sendPresenceUpdate("paused", jid);
  } catch {
    // ignore
  }
  await sendText(workspaceId, jid, text);
}

/** Sends a file (e.g. a fee statement PDF) with an optional caption. */
export async function sendDocument(
  workspaceId: string,
  jid: string,
  file: { buffer: Buffer; fileName: string; mimetype: string; caption?: string },
) {
  if (!bots.get(workspaceId)?.sock) throw new Error("WhatsApp not connected");
  await waitTurn(workspaceId);
  const socket = bots.get(workspaceId)?.sock;
  if (!socket) throw new Error("WhatsApp not connected");
  await socket.sendMessage(jid, {
    document: file.buffer,
    mimetype: file.mimetype,
    fileName: file.fileName,
    caption: file.caption,
  });
}

export async function sendText(workspaceId: string, jid: string, text: string) {
  if (!bots.get(workspaceId)?.sock) throw new Error("WhatsApp not connected");
  await waitTurn(workspaceId);
  // The bot may have disconnected while this waited.
  const socket = bots.get(workspaceId)?.sock;
  if (!socket) throw new Error("WhatsApp not connected");
  await socket.sendMessage(jid, { text });
}
