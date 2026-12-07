import { nayaBrandMarker, nayaGroupOf, type NayaInstruction } from "@repo/shared";
import { audit } from "../auth/index.js";
import { HttpError } from "../../lib/http-error.js";
import { bridge, type Actor } from "./bridge.js";
import { findBrand } from "./brands.js";
import { currentBoard, setCardPic } from "./checklist.js";

// "Instruksi ke Naya", from the dashboard or from WhatsApp (TUGAS): the card goes on the Hermes
// Kanban, and Naya keeps who asked (they hear back when the AI is done and when it is approved)
// and who reviews it.

export async function createInstruction(workspaceId: string, input: NayaInstruction, actor: Actor, via: "dashboard" | "whatsapp" = "dashboard") {
  const { pic, next, brandId, ...instruction } = input;
  if (brandId) {
    // The brand rides along as a marker line; claude-worker reads it back and puts the Brand Bible in the prompt.
    const brand = await findBrand(workspaceId, brandId);
    if (!brand) throw new HttpError(400, "Brand tidak ditemukan.");
    const marker = nayaBrandMarker(brand);
    const body = instruction.body?.trim() ? `${instruction.body.trim()}\n\n${marker}` : marker;
    if (body.length > 4000) throw new HttpError(400, `Detail terlalu panjang untuk ditambah brand; maksimal ${4000 - marker.length - 2} karakter.`);
    instruction.body = body;
  }
  const created = await bridge.instruct(instruction, actor);
  // Who reviews the result: a chosen member, a whole team (all designers or developers), or
  // "auto": the most available sales/PM member when the AI hands it over.
  const board = created.board ?? input.board ?? (await currentBoard());
  const group = nayaGroupOf(pic);
  await setCardPic(workspaceId, board, created.id, pic === "auto" || group ? null : pic, { createdBy: actor.id, pool: pic === "auto" ? "review" : null, group, next });
  await audit(workspaceId, actor.id, "naya.instruct", "kanban_task", created.id, {
    title: input.title,
    board,
    assignee: input.assignee,
    pic,
    next,
    brandId,
    via,
  });
  return { ...created, board };
}
