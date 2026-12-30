import { inflateRawSync } from "node:zlib";

// The text of a Word file (.docx): a zip whose word/document.xml holds the paragraphs. Only that one
// entry is read, and never past MAX_XML_BYTES, so a crafted file cannot fill the memory.

const MAX_XML_BYTES = 20 * 1024 * 1024;
const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** One file out of a zip; null when the zip has no such file. Throws on a damaged zip. */
function unzipEntry(zip: Buffer, name: string): Buffer | null {
  // The end record is in the last 64 KB: it may be followed by a comment.
  let end = zip.length - 22;
  const stop = Math.max(0, end - 0xffff);
  while (end >= stop && zip.readUInt32LE(end) !== END_OF_DIRECTORY) end--;
  if (end < stop) throw new Error("not a zip");
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0 && zip.readUInt32LE(at) === DIRECTORY_ENTRY; left--) {
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString("utf8", at + 46, at + 46 + nameLength) === name) {
      const method = zip.readUInt16LE(at + 10);
      const local = zip.readUInt32LE(at + 42);
      const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(from, from + zip.readUInt32LE(at + 20));
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES });
      throw new Error("unknown compression");
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return null;
}

const decode = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, named) => {
    if (named) return ENTITIES[named] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** The text, a line per paragraph; null when the bytes are not a readable Word file. */
export function docxText(bytes: Uint8Array): string | null {
  try {
    const xml = unzipEntry(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), "word/document.xml")?.toString("utf8");
    if (!xml) return null;
    let text = "";
    // Only <w:t> is text on the page (deleted text is <w:delText>). A text box is there twice, the
    // second time in mc:Fallback for old readers.
    for (const [tag, , run] of xml.replace(/<mc:Fallback>.*?<\/mc:Fallback>/gs, "").matchAll(/<w:t(\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\b[^>]*>|<\/w:p>/g)) {
      if (run !== undefined) text += decode(run);
      else text += tag === "<w:tab/>" ? "\t" : "\n";
    }
    return text.replace(/\0/g, "").replace(/\n{3,}/g, "\n\n").trim();
  } catch {
    return null;
  }
}
