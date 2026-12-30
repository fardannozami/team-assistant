import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import { docxText } from "./lib/docx.js";

/** A zip with one file, as small as the format allows. */
function zip(name: string, content: string | Buffer) {
  const data = deflateRawSync(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(data.length, 20);
  entry.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([local, Buffer.from(name), data, entry, Buffer.from(name), end]);
}
const word = (body: string) => docxText(zip("word/document.xml", `<w:document>${body}</w:document>`));

describe("the text of a Word file", () => {
  test("paragraphs and tables, as a real writer makes them", async () => {
    const cell = (text: string) => new TableCell({ children: [new Paragraph(text)] });
    const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [
      new Paragraph({ children: [new TextRun("Kopi "), new TextRun({ text: "literan <1L> & galon", bold: true })] }),
      new Table({ rows: [new TableRow({ children: [cell("Harga"), cell("Rp90.000")] })] }),
    ] }] }));
    expect(docxText(bytes)).toBe("Kopi literan <1L> & galon\nHarga\nRp90.000");
  });

  test("leaves out deleted text and the second copy of a text box", () => {
    expect(word("<w:p><w:r><w:delText>lama</w:delText><w:t>baru</w:t></w:r></w:p>")).toBe("baru");
    expect(word("<w:p><w:t>a</w:t><mc:Fallback><w:t>a</w:t></mc:Fallback><w:tab/><w:t xml:space=\"preserve\">&#x1F600; b</w:t></w:p>")).toBe("a\t😀 b");
  });

  test("is null for anything else, and for a file that unpacks to far too much", () => {
    expect(docxText(Buffer.from("%PDF-1.4"))).toBeNull();
    expect(docxText(Buffer.alloc(0))).toBeNull();
    expect(docxText(zip("ppt/presentation.xml", "<p/>"))).toBeNull();
    expect(docxText(zip("word/document.xml", Buffer.alloc(21 * 1024 * 1024)))).toBeNull();
  });
});
