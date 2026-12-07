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

describe("PowerPoint from the agent's result", () => {
  const deckJson = {
    title: "Pitch Toko Maju Jaya",
    slides: [
      { layout: "title", title: "Satu Sistem Kasir", subtitle: "Proposal POS" },
      { layout: "bullets", title: "Masalah", bullets: ["Stok tidak terlihat", "Laporan manual"], notes: "Tekankan kerugian stok" },
      { layout: "stats", title: "Investasi", stats: [{ value: "Rp100 jt", label: "Opsi Utama" }, { value: "12 mg", label: "Sampai live" }] },
      { layout: "table", title: "Fase", table: { header: ["Fase", "Minggu"], rows: [["Discovery", "1-2"], ["Build", "3-9"]] } },
      { layout: "two_column", title: "Termasuk", left: { heading: "Ya", bullets: ["Training"] }, right: { heading: "Tidak", bullets: ["Hardware"] } },
      { layout: "sparkles", title: "Layout tak dikenal", bullets: ["jadi bullets"] },
    ],
  };
  const withDeck = `# Pitch\n\nRingkasan deck.\n\n\`\`\`naya-deck\n${JSON.stringify(deckJson)}\n\`\`\``;

  test("a naya-deck block is the deck; Word and Excel leave it out", async () => {
    const { deckOf, withoutDeck } = await import("./modules/naya/deck.js");
    const found = deckOf(withDeck, "Kartu")!;
    expect(found.source).toBe("deck");
    expect(found.deck.slides.map((slide) => slide.layout)).toEqual(["title", "bullets", "stats", "table", "two_column", "bullets"]);
    expect(found.deck.slides[1]!.notes).toBe("Tekankan kerugian stok");
    expect(withoutDeck(withDeck)).toBe("# Pitch\n\nRingkasan deck.");
    // A block cut short is skipped; without other slides there is no deck.
    expect(deckOf("```naya-deck\n{\"slides\": [\n```", "Kartu")).toBeNull();
  });

  test("Marp slide code and plain headings also make slides", async () => {
    const { deckOf } = await import("./modules/naya/deck.js");
    const marp = "Bahan:\n\n```markdown\n---\nmarp: true\ntheme: default\n---\n\n# Satu Sistem Kasir\n\nProposal POS\n\n---\n\n## Timeline\n\nGo-live minggu 11.\n\n| Fase | Minggu |\n|---|---|\n| Build | 3-9 |\n\n<!-- Jelaskan fase build -->\n\n---\n\n<!-- _class: lead -->\n## Langkah berikutnya\n\n- Presentasi\n- Tanda tangan\n```";
    const fromMarp = deckOf(marp, "Kartu")!;
    expect(fromMarp.source).toBe("marp");
    expect(fromMarp.deck.slides).toEqual([
      { layout: "title", title: "Satu Sistem Kasir", subtitle: "Proposal POS", notes: undefined },
      { layout: "table", title: "Timeline", subtitle: "Go-live minggu 11.", table: { header: ["Fase", "Minggu"], rows: [["Build", "3-9"]] }, notes: "Jelaskan fase build" },
      { layout: "bullets", title: "Langkah berikutnya", bullets: ["Presentasi", "Tanda tangan"], notes: undefined },
    ]);

    const fromHeadings = deckOf("# Proposal\n\nUntuk Toko Maju Jaya.\n\n## Masalah\n\n- A\n- B\n\n## Solusi\n\nSatu sistem.", "Kartu")!;
    expect(fromHeadings.source).toBe("headings");
    expect(fromHeadings.deck.slides.map((slide) => [slide.layout, slide.title])).toEqual([["title", "Proposal"], ["bullets", "Masalah"], ["bullets", "Solusi"]]);
    expect(deckOf("# Satu bagian\n\nTeks saja.", "Kartu")).toBeNull();
  });

  test("the .pptx has every slide, the brand's colour and font, and speaker notes", async () => {
    const { deckOf, presentation, themeOf } = await import("./modules/naya/deck.js");
    expect(themeOf(null)).toMatchObject({ primary: "1F6FEB", font: "Calibri" });
    const theme = themeOf({ name: "Klien Retail", colors: ["#E11D48", "#111827"], fonts: "Poppins (judul), Inter" });
    expect(theme).toEqual({ primary: "E11D48", secondary: "111827", font: "Poppins", brand: "Klien Retail" });

    const pptx = await presentation(deckOf(withDeck, "Kartu")!.deck, theme);
    const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
    const dir = await mkdtemp(`${(await import("node:os")).tmpdir()}/naya-pptx-`);
    await writeFile(`${dir}/d.pptx`, pptx);
    const list = Bun.spawnSync(["unzip", "-l", `${dir}/d.pptx`]).stdout.toString();
    const slides = [1, 2, 3, 4].map((n) => Bun.spawnSync(["unzip", "-p", `${dir}/d.pptx`, `ppt/slides/slide${n}.xml`]).stdout.toString());
    const slide = (n: number) => slides[n - 1]!;
    const notes = Bun.spawnSync(["unzip", "-p", `${dir}/d.pptx`, "ppt/notesSlides/notesSlide2.xml"]).stdout.toString();
    await rm(dir, { recursive: true, force: true });
    expect(list.match(/ppt\/slides\/slide\d+\.xml/g)).toHaveLength(6);
    expect(slide(1)).toContain("Satu Sistem Kasir");
    expect(slide(1)).toContain('val="E11D48"');
    expect(slide(2)).toContain('typeface="Poppins"');
    expect(slide(3)).toContain("Rp100 jt");
    expect(slide(4)).toContain("Discovery");
    expect(notes).toContain("Tekankan kerugian stok");
  });
});
