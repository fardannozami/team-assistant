/** Downloads of an agent's result: Word (.docx, .doc), Excel (.xlsx, .xls) and CSV, read back. */
import { describe, expect, test } from "bun:test";
import * as XLSX from "xlsx";
import { cellValue, deliverableMarkdown, fileName, markdownTables, spreadsheet, wordDocument, wordHtml } from "./modules/naya/export.js";

const RESULT = `# Proposal POS Toko Maju Jaya

Ringkasan **penting** untuk *pemilik* toko. Lihat [contoh](https://digdaya.co).

## Estimasi per fase

| Fase | Hari | Biaya |
|---|---:|---:|
| Discovery | 5 | Rp 15.000.000 |
| Build | 40 | Rp 72.500.000 |
| Garansi | 10 | Rp95,3 jt |

## Termin

| Termin | Porsi |
|---|---|
| DP | 30% |
| UAT | 25% |

- Satu
  - Dua
1. Pertama
2. Kedua

<script>alert(1)</script>

---

**Saran langkah berikutnya:** kirim ke klien.`;

describe("the agent's result as files", () => {
  test("only the deliverable, not the card's next-step advice or email template", () => {
    const md = deliverableMarkdown(`${RESULT}\n\n### Template email\n\n\`\`\`email\nHalo\n\`\`\``);
    expect(md).not.toContain("Saran langkah berikutnya");
    expect(md).not.toContain("Template email");
    expect(deliverableMarkdown("Hasil saja")).toBe("Hasil saja");
    expect(fileName("Proposal POS: Toko Maju Jaya", "docx")).toBe("proposal-pos-toko-maju-jaya.docx");
    expect(fileName("!!!", "csv")).toBe("hasil-naya.csv");
  });

  test("numbers are numbers in Excel, Indonesian writing included", () => {
    expect(cellValue("83")).toEqual({ v: 83 });
    expect(cellValue("1.500.000")).toEqual({ v: 1500000 });
    expect(cellValue("95,3")).toEqual({ v: 95.3 });
    expect(cellValue("Rp 15.000.000")).toEqual({ v: 15000000, z: '"Rp" #,##0' });
    expect(cellValue("30%")).toEqual({ v: 0.3, z: "0%" });
    expect(cellValue("Rp95,3 jt")).toEqual({ v: "Rp95,3 jt" });
    expect(cellValue("Discovery")).toEqual({ v: "Discovery" });
  });

  test("each table becomes a sheet named after its heading", () => {
    const md = deliverableMarkdown(RESULT);
    const tables = markdownTables(md);
    expect(tables.map((table) => table.name)).toEqual(["Estimasi per fase", "Termin"]);

    const book = XLSX.read(spreadsheet(tables, "xlsx"));
    expect(book.SheetNames).toEqual(["Estimasi per fase", "Termin"]);
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["Estimasi per fase"]!);
    expect(rows[0]).toEqual({ Fase: "Discovery", Hari: 5, Biaya: 15000000 });
    expect(rows[2]).toMatchObject({ Biaya: "Rp95,3 jt" });

    const xls = spreadsheet(tables, "xls");
    expect([...xls.subarray(0, 4)]).toEqual([0xd0, 0xcf, 0x11, 0xe0]); // Excel 97-2003 (OLE)
    expect(XLSX.read(xls).SheetNames).toHaveLength(2);

    const csv = spreadsheet(tables.slice(0, 1), "csv").toString("utf8");
    expect(csv.startsWith("\uFEFFFase,Hari,Biaya\nDiscovery,5,")).toBe(true);
    expect(spreadsheet(tables, "csv").toString("utf8")).toContain("Termin\nTermin,Porsi");
  });

  test("Word: a real .docx, and a .doc Word opens, with raw HTML kept as text", async () => {
    const md = deliverableMarkdown(RESULT);
    const docx = await wordDocument("Proposal POS", md);
    expect(docx.subarray(0, 2).toString()).toBe("PK");
    // The text inside word/document.xml, in order: title, headings, table cells, list items.
    const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
    const dir = await mkdtemp(`${(await import("node:os")).tmpdir()}/naya-docx-`);
    await writeFile(`${dir}/r.docx`, docx);
    const xml = Bun.spawnSync(["unzip", "-p", `${dir}/r.docx`, "word/document.xml"]).stdout.toString();
    await rm(dir, { recursive: true, force: true });
    const words = [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((match) => match[1]).join("|");
    expect(words).toContain("Proposal POS Toko Maju Jaya");
    expect(words).toContain("penting");
    expect(words).toContain("Rp 15.000.000");
    expect(words).toContain("1. |Pertama");
    expect(words).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(xml).toContain("<w:tbl>");
    expect(xml).toContain('w:val="Heading2"');

    const doc = wordHtml("Proposal POS", md).toString("utf8");
    expect(doc).toContain("urn:schemas-microsoft-com:office:word");
    expect(doc).toContain("<table>");
    expect(doc).toContain("<strong>penting</strong>");
    expect(doc).not.toContain("<script>");
    expect(doc).toContain("&lt;script&gt;");
  });
});
