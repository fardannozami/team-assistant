import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import { Marked, type Token, type Tokens } from "marked";
import * as XLSX from "xlsx";

// Downloads of an agent's result (Markdown) as office files, made here on request: the agents
// only write text and keep no tools. Word as .docx, and as .doc (HTML that Word opens, for old
// versions); every Markdown table as a sheet in .xlsx or .xls (Excel 97-2003), or as .csv;
// PowerPoint (.pptx) from the slides in it (deck.ts).

export const EXPORT_FORMATS = ["docx", "doc", "xlsx", "xls", "csv", "pptx"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const CONTENT_TYPES: Record<ExportFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv; charset=utf-8",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const marked = new Marked({ gfm: true });

/** The deliverable without what claude-worker adds for the card (next-step advice, email template). */
export function deliverableMarkdown(body: string): string {
  const cuts = [body.indexOf("\n\n---\n\n**Saran langkah berikutnya:**"), body.indexOf("\n\n### Template email\n")].filter((at) => at >= 0);
  return (cuts.length ? body.slice(0, Math.min(...cuts)) : body).trim();
}

/** "Proposal POS: Toko Maju Jaya" → "proposal-pos-toko-maju-jaya.docx". */
export function fileName(title: string, format: ExportFormat): string {
  const base = title.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "hasil-naya";
  return `${base}.${format}`;
}

/* ---------- Plain text of inline Markdown ---------- */

function plain(tokens: Token[] | undefined, fallback = ""): string {
  if (!tokens) return fallback;
  return tokens
    .map((token) => {
      if ("tokens" in token && token.tokens?.length) return plain(token.tokens);
      if (token.type === "br") return "\n";
      if (token.type === "image") return (token as Tokens.Image).text;
      return "text" in token ? String(token.text) : "";
    })
    .join("");
}

/* ---------- Tables (Excel, CSV) ---------- */

export interface SheetTable { name: string; rows: string[][] }

/** Every table in the Markdown, named after the heading above it. */
export function markdownTables(markdown: string): SheetTable[] {
  const tables: SheetTable[] = [];
  let heading = "";
  for (const token of marked.lexer(markdown)) {
    if (token.type === "heading") heading = plain(token.tokens, token.text).trim();
    if (token.type !== "table") continue;
    const table = token as Tokens.Table;
    tables.push({
      name: heading || `Tabel ${tables.length + 1}`,
      rows: [table.header.map((cell) => plain(cell.tokens, cell.text).trim()), ...table.rows.map((row) => row.map((cell) => plain(cell.tokens, cell.text).trim()))],
    });
  }
  return tables;
}

/**
 * A cell as Excel should hold it: a number when it is one, in Indonesian or plain writing
 * ("1.500.000", "95,3", "Rp 1.500.000", "30%"), else the text. "Rp95,3 jt" stays text.
 */
export function cellValue(text: string): { v: string | number; z?: string } {
  const raw = text.replace(/\s+/g, " ").trim();
  const rupiah = /^Rp\.?\s?/i.test(raw);
  const percent = /%$/.test(raw);
  const body = raw.replace(/^Rp\.?\s?/i, "").replace(/%$/, "").trim();
  let number: number | undefined;
  if (/^-?\d+$/.test(body)) number = Number(body);
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(body)) number = Number(body.replace(/\./g, "").replace(",", "."));
  else if (/^-?\d+,\d+$/.test(body)) number = Number(body.replace(",", "."));
  else if (/^-?\d+\.\d{1,2}$/.test(body)) number = Number(body);
  if (number === undefined || !Number.isFinite(number)) return { v: raw };
  if (percent) return { v: number / 100, z: "0%" };
  if (rupiah) return { v: number, z: '"Rp" #,##0' };
  return { v: number };
}

function sheetName(name: string, taken: Set<string>): string {
  const base = name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Tabel";
  let candidate = base;
  for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) candidate = `${base.slice(0, 25)} ${n}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

function sheetOf(rows: string[][]): XLSX.WorkSheet {
  const sheet = XLSX.utils.aoa_to_sheet(rows.map((row, index) => (index === 0 ? row : row.map((cell) => cellValue(cell).v))));
  rows.forEach((row, r) => {
    if (r === 0) return;
    row.forEach((cell, c) => {
      const format = cellValue(cell).z;
      const ref = XLSX.utils.encode_cell({ r, c });
      if (format && sheet[ref]) sheet[ref].z = format;
    });
  });
  sheet["!cols"] = (rows[0] ?? []).map((_, c) => ({ wch: Math.min(60, Math.max(8, ...rows.map((row) => (row[c] ?? "").length + 2))) }));
  return sheet;
}

export function spreadsheet(tables: SheetTable[], format: "xlsx" | "xls" | "csv"): Buffer {
  if (format === "csv") {
    // One table as is; several one after another, each under its name.
    const parts = tables.map((table) => XLSX.utils.sheet_to_csv(sheetOf(table.rows)));
    const text = tables.length === 1 ? parts[0]! : tables.map((table, i) => `${csvField(table.name)}\n${parts[i]}`).join("\n\n");
    return Buffer.from(`\uFEFF${text}\n`, "utf8");
  }
  const book = XLSX.utils.book_new();
  const taken = new Set<string>();
  for (const table of tables) XLSX.utils.book_append_sheet(book, sheetOf(table.rows), sheetName(table.name, taken));
  return XLSX.write(book, { type: "buffer", bookType: format === "xls" ? "biff8" : "xlsx" }) as Buffer;
}

const csvField = (text: string) => (/[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

/* ---------- Word (.docx) ---------- */

type Style = { bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean };

function runs(tokens: Token[] | undefined, style: Style = {}): ParagraphChild[] {
  if (!tokens) return [];
  return tokens.flatMap((token): ParagraphChild[] => {
    switch (token.type) {
      case "strong":
        return runs(token.tokens, { ...style, bold: true });
      case "em":
        return runs(token.tokens, { ...style, italics: true });
      case "del":
        return runs(token.tokens, { ...style, strike: true });
      case "codespan":
        return [new TextRun({ text: (token as Tokens.Codespan).text, font: "Consolas", bold: style.bold, italics: style.italics })];
      case "br":
        return [new TextRun({ text: "", break: 1 })];
      case "link": {
        const link = token as Tokens.Link;
        const children = runs(link.tokens, style).filter((child): child is TextRun => child instanceof TextRun);
        return /^https?:\/\//i.test(link.href) ? [new ExternalHyperlink({ link: link.href, children: children.length ? children : [new TextRun({ text: link.href, style: "Hyperlink" })] })] : children;
      }
      case "image":
        return [new TextRun({ text: (token as Tokens.Image).text, italics: true })];
      default:
        if ("tokens" in token && token.tokens?.length) return runs(token.tokens, style);
        return "text" in token && token.text ? [new TextRun({ text: decode(String(token.text)), bold: style.bold, italics: style.italics, strike: style.strike })] : [];
    }
  });
}

/** marked keeps entities escaped in text tokens ("&amp;", "&quot;"); Word wants the characters. */
const decode = (text: string) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const CELL_BORDER = { style: BorderStyle.SINGLE, size: 4, color: "999999" };

function blocks(tokens: Token[], level = 0): (Paragraph | Table)[] {
  return tokens.flatMap((token): (Paragraph | Table)[] => {
    switch (token.type) {
      case "heading":
        return [new Paragraph({ heading: HEADINGS[Math.min(token.depth, 6) - 1], children: runs(token.tokens) })];
      case "paragraph":
        return [new Paragraph({ children: runs(token.tokens), spacing: { after: 120 } })];
      case "text":
        return [new Paragraph({ children: runs("tokens" in token ? token.tokens : undefined) })];
      case "list": {
        const list = token as Tokens.List;
        return list.items.flatMap((item, index) => {
          const [first, ...rest] = item.tokens;
          const inline = first && (first.type === "text" || first.type === "paragraph") ? runs((first as Tokens.Text).tokens ?? [{ type: "text", raw: first.raw, text: first.raw } as Token]) : [];
          const marker = list.ordered ? [new TextRun({ text: `${Number(list.start || 1) + index}. ` })] : [];
          const check = item.task ? [new TextRun({ text: item.checked ? "☑ " : "☐ " })] : [];
          const paragraph = list.ordered
            ? new Paragraph({ children: [...marker, ...check, ...inline], indent: { left: 360 * (level + 1), hanging: 260 } })
            : new Paragraph({ children: [...check, ...inline], bullet: { level: Math.min(level, 8) } });
          const nested = (first && inline.length ? rest : item.tokens).filter((child) => child.type !== "space");
          return [paragraph, ...blocks(nested, level + 1)];
        });
      }
      case "table": {
        const table = token as Tokens.Table;
        const row = (cells: Tokens.TableCell[], header: boolean) =>
          new TableRow({
            tableHeader: header,
            children: cells.map((cell) => new TableCell({
              children: [new Paragraph({ children: runs(cell.tokens, header ? { bold: true } : {}), alignment: cell.align === "right" ? AlignmentType.RIGHT : cell.align === "center" ? AlignmentType.CENTER : AlignmentType.LEFT })],
              shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: "EDEFF2" } : undefined,
              borders: { top: CELL_BORDER, bottom: CELL_BORDER, left: CELL_BORDER, right: CELL_BORDER },
            })),
          });
        return [new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [row(table.header, true), ...table.rows.map((cells) => row(cells, false))] }), new Paragraph({ children: [] })];
      }
      case "code":
        return (token as Tokens.Code).text.split("\n").map((line) => new Paragraph({ children: [new TextRun({ text: line || " ", font: "Consolas", size: 20 })], shading: { type: ShadingType.CLEAR, color: "auto", fill: "F4F5F7" } }));
      case "blockquote":
        return blocks((token as Tokens.Blockquote).tokens, level);
      case "hr":
        return [new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "BBBBBB", space: 1 } } })];
      case "html":
        return [new Paragraph({ children: [new TextRun({ text: (token as Tokens.HTML).text.trim() })] })];
      case "space":
        return [];
      default:
        return "text" in token && token.text ? [new Paragraph({ children: [new TextRun({ text: String(token.text) })] })] : [];
    }
  });
}

export async function wordDocument(title: string, markdown: string): Promise<Buffer> {
  const tokens = marked.lexer(markdown);
  // The card's title on top, unless the result already opens with its own title.
  const first = tokens.find((token) => token.type !== "space");
  const head = first?.type === "heading" && first.depth === 1 ? [] : [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title })] })];
  const document = new Document({
    creator: "Naya · Digdaya",
    title,
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ children: [...head, ...blocks(tokens)] }],
  });
  return Packer.toBuffer(document);
}

/* ---------- Word 97-2003 (.doc): HTML that Word opens ---------- */

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Raw HTML in the agent's text is shown as text, never kept as markup. */
const safeMarked = new Marked({ gfm: true, renderer: { html: (token) => escapeHtml(token.text) } });

export function wordHtml(title: string, markdown: string): Buffer {
  const body = safeMarked.parse(markdown, { async: false }) as string;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4pt 6pt;vertical-align:top}th{background:#EDEFF2}code,pre{font-family:Consolas,monospace}pre{background:#F4F5F7;padding:6pt}</style>
</head><body>${body.trimStart().startsWith("<h1") ? "" : `<h1>${escapeHtml(title)}</h1>`}${body}</body></html>`;
  return Buffer.from(`\uFEFF${html}`, "utf8");
}
