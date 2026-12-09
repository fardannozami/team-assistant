/**
 * Photos for Naya: what counts as an image, how the store keeps them, and how each conversation
 * names them for the model ("Gambar N").
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { imageIdsIn, NAYA_IMAGE_MAX, withImageMarkers, withoutImageMarkers } from "@repo/shared";
import { isImageId, loadImage, MAX_IMAGE_BYTES, saveImage, sniffImage } from "./lib/media.js";
import { conversationImages, turnPrompt, type DiscussionMessage } from "./modules/naya/discussions.js";
import { fallbackImages, fallbackPrompt } from "./modules/ai/claude-fallback.js";
import { contentText, type ChatMessage } from "./modules/ai/client.js";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);

const dir = await mkdtemp(join(tmpdir(), "naya-media-"));
process.env.NAYA_MEDIA_DIR = dir;
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("media store", () => {
  test("knows images by their bytes, not their name", () => {
    expect(sniffImage(PNG)).toBe("image/png");
    expect(sniffImage(JPEG)).toBe("image/jpeg");
    expect(sniffImage(new TextEncoder().encode("RIFF....WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("GIF89a"))).toBe("image/gif");
    expect(sniffImage(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });

  test("saves and loads an image by id", async () => {
    const id = await saveImage(JPEG);
    expect(isImageId(id)).toBe(true);
    expect(id.endsWith(".jpg")).toBe(true);
    const image = await loadImage(id);
    expect(image?.mediaType).toBe("image/jpeg");
    expect(Buffer.from(image!.data, "base64")).toEqual(Buffer.from(JPEG));
  });

  test("refuses non-images, oversized files and foreign ids", async () => {
    await expect(saveImage(new TextEncoder().encode("hello"))).rejects.toThrow("Format");
    await expect(saveImage(new Uint8Array(MAX_IMAGE_BYTES + 1))).rejects.toThrow("terlalu besar");
    expect(await loadImage("../../etc/passwd")).toBeNull();
    expect(await loadImage("00000000-0000-0000-0000-000000000000.png")).toBeNull();
  });
});

describe("photos in a discussion", () => {
  const at = "";
  const messages: DiscussionMessage[] = [
    { role: "user", text: "lihat ini", at, images: ["a.png", "b.png"] },
    { role: "naya", text: "oke", at },
    { role: "user", text: "dan ini", at, images: ["c.png"] },
  ];

  test("numbered in the order they were sent", () => {
    expect(conversationImages(messages)).toEqual([
      { id: "a.png", label: "Gambar 1" },
      { id: "b.png", label: "Gambar 2" },
      { id: "c.png", label: "Gambar 3" },
    ]);
  });

  test("each line names its photos", () => {
    const prompt = turnPrompt(messages, null, "diskusi");
    expect(prompt).toContain("[Orang] lihat ini (lampiran: Gambar 1; Gambar 2)");
    expect(prompt).toContain("[Orang] dan ini (lampiran: Gambar 3)");
  });

  test("photos older than the newest few are named as not shown", () => {
    const many: DiscussionMessage[] = Array.from({ length: 7 }, (_, i) => ({ role: "user", text: `${i}`, at, images: [`${i}.png`] }));
    const prompt = turnPrompt(many, null, "diskusi");
    expect(prompt).toContain("[Orang] 0 (lampiran: Gambar 1, tidak ditampilkan lagi)");
    expect(prompt).toContain("[Orang] 6 (lampiran: Gambar 7)");
  });
});

describe("photos in the assistant's Claude fallback", () => {
  const url = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
  const messages: ChatMessage[] = [
    { role: "system", content: "sys" },
    { role: "user", content: [{ type: "text", text: "apa ini?" }, { type: "image_url", image_url: { url } }] },
  ];

  test("the prompt names the photo and the turn carries it", () => {
    expect(fallbackPrompt(messages, []).prompt).toContain("[pengguna] apa ini? (lampiran: Gambar 1)");
    expect(fallbackImages(messages)).toEqual([{ label: "Gambar 1", mediaType: "image/png", data: Buffer.from(PNG).toString("base64") }]);
  });

  test("text of a message with parts", () => {
    expect(contentText(messages[1]!.content)).toBe("apa ini?");
    expect(contentText(null)).toBe("");
  });
});

describe("image markers on cards", () => {
  const a = "11111111-2222-3333-4444-555555555555.png";
  const b = "aaaaaaaa-2222-3333-4444-555555555555.jpg";

  test("added on their own line, read back, and stripped", () => {
    const text = withImageMarkers("Perbaiki warna tombol", [a, b]);
    expect(text).toBe(`Perbaiki warna tombol\n\nGambar terlampir: [gambar:${a}] [gambar:${b}]`);
    expect(imageIdsIn(text)).toEqual([a, b]);
    expect(withoutImageMarkers(text)).toBe("Perbaiki warna tombol");
  });

  test("no images, no line; foreign ids and extras dropped", () => {
    expect(withImageMarkers("teks", [])).toBe("teks");
    expect(withImageMarkers("", [a])).toBe(`Gambar terlampir: [gambar:${a}]`);
    expect(imageIdsIn(withImageMarkers("x", ["../etc/passwd", a]))).toEqual([a]);
    expect(imageIdsIn(withImageMarkers("x", Array.from({ length: 8 }, () => a)))).toEqual([a]);
    const many = Array.from({ length: 8 }, (_, i) => `${String(i).padStart(8, "0")}-2222-3333-4444-555555555555.png`);
    expect(imageIdsIn(withImageMarkers("x", many))).toHaveLength(NAYA_IMAGE_MAX);
  });
});
