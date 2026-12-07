import pptxgen from "pptxgenjs";
import { Marked, type Token, type Tokens } from "marked";

// PowerPoint from an agent's result, made here on request (the agents only write text). The slides
// come from, in order:
// 1. a ```naya-deck block: the deck as JSON, which claude-worker asks for when a task wants slides;
// 2. Marp slide code (a fenced block with "marp: true"), which agents wrote before that existed;
// 3. the result's own headings: each "##" section a slide.
// The card's brand (Panduan Brand) sets the colours and the font.

export const DECK_LAYOUTS = ["title", "section", "bullets", "two_column", "table", "stats", "quote"] as const;
export type DeckLayout = (typeof DECK_LAYOUTS)[number];

export interface DeckSlide {
  layout: DeckLayout;
  title: string;
  subtitle?: string;
  bullets?: string[];
  left?: { heading?: string; bullets: string[] };
  right?: { heading?: string; bullets: string[] };
  table?: { header: string[]; rows: string[][] };
  stats?: { value: string; label: string }[];
  quote?: string;
  notes?: string;
}
export interface Deck { title: string; subtitle?: string; slides: DeckSlide[] }
export type DeckSource = "deck" | "marp" | "headings";

// The types read this CommonJS package's default export as the module; at runtime it is the class.
const PptxGenJS = ((pptxgen as unknown as { default?: typeof pptxgen.default }).default ?? pptxgen) as typeof pptxgen.default;

const MAX_SLIDES = 80;
const MAX_BULLETS = 8;
const marked = new Marked({ gfm: true });

/* ---------- Reading the deck ---------- */

const str = (value: unknown, max = 500): string => (typeof value === "string" ? value.trim().slice(0, max) : typeof value === "number" ? String(value) : "");
const strs = (value: unknown, max = 30): string[] => (Array.isArray(value) ? value.map((item) => str(item, 400)).filter(Boolean).slice(0, max) : []);
const column = (value: unknown) => (value && typeof value === "object" ? { heading: str((value as Record<string, unknown>).heading, 200) || undefined, bullets: strs((value as Record<string, unknown>).bullets, MAX_BULLETS) } : undefined);

/** A deck as the agent wrote it, kept within bounds; unknown layouts read as bullets. */
export function normalizeDeck(raw: unknown, fallbackTitle: string): Deck | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const slides = (Array.isArray(data.slides) ? data.slides : [])
    .filter((slide): slide is Record<string, unknown> => Boolean(slide) && typeof slide === "object")
    .slice(0, MAX_SLIDES)
    .map((slide): DeckSlide => {
      const layout = (DECK_LAYOUTS as readonly string[]).includes(str(slide.layout)) ? (str(slide.layout) as DeckLayout) : "bullets";
      const table = slide.table && typeof slide.table === "object" ? (slide.table as Record<string, unknown>) : undefined;
      return {
        layout,
        title: str(slide.title, 200),
        subtitle: str(slide.subtitle, 300) || undefined,
        bullets: strs(slide.bullets).length ? strs(slide.bullets) : undefined,
        left: column(slide.left),
        right: column(slide.right),
        table: table ? { header: strs(table.header, 12), rows: (Array.isArray(table.rows) ? table.rows : []).slice(0, 60).map((row) => strs(row, 12)) } : undefined,
        stats: Array.isArray(slide.stats) ? slide.stats.slice(0, 4).map((stat) => ({ value: str((stat as Record<string, unknown>)?.value, 40), label: str((stat as Record<string, unknown>)?.label, 120) })).filter((stat) => stat.value) : undefined,
        quote: str(slide.quote, 600) || undefined,
        notes: str(slide.notes, 3000) || undefined,
      };
    })
    .filter((slide) => slide.title || slide.bullets?.length || slide.table || slide.stats?.length || slide.quote);
  if (!slides.length) return null;
  return { title: str(data.title, 200) || fallbackTitle, subtitle: str(data.subtitle, 300) || undefined, slides };
}

const DECK_BLOCK = /(^|\n)(`{3,}|~{3,})naya-deck[^\n]*\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/;

/** The result without its ```naya-deck block, for Word and Excel (the JSON is for slides only). */
export function withoutDeck(markdown: string): string {
  return markdown.replace(DECK_BLOCK, "$1").replace(/\n{3,}/g, "\n\n").trim();
}

function plain(tokens: Token[] | undefined, fallback = ""): string {
  if (!tokens) return fallback;
  return tokens
    .map((token) => ("tokens" in token && token.tokens?.length ? plain(token.tokens) : token.type === "br" ? " " : "text" in token ? String(token.text) : ""))
    .join("")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function listItems(list: Tokens.List, depth = 0): string[] {
  return list.items.flatMap((item) => {
    const nested = item.tokens.filter((token): token is Tokens.List => token.type === "list");
    const text = plain(item.tokens.filter((token) => token.type !== "list")).trim();
    return [`${"  ".repeat(depth)}${text}`, ...nested.flatMap((child) => listItems(child, depth + 1))];
  });
}

/** One slide from a chunk of Markdown (a Marp slide, or a "##" section). */
export function slideFromMarkdown(markdown: string, first = false): DeckSlide[] {
  const tokens = marked.lexer(markdown);
  let title = "";
  let subtitle: string | undefined;
  const bullets: string[] = [];
  const tables: Tokens.Table[] = [];
  const notes: string[] = [];
  for (const token of tokens) {
    if (token.type === "heading" && !title) title = plain(token.tokens, token.text).trim();
    else if (token.type === "heading") bullets.push(plain(token.tokens, token.text).trim());
    else if (token.type === "list") bullets.push(...listItems(token as Tokens.List));
    else if (token.type === "table") tables.push(token as Tokens.Table);
    else if (token.type === "paragraph") bullets.push(...plain(token.tokens, token.text).split("\n").map((line) => line.trim()).filter(Boolean));
    else if (token.type === "blockquote") bullets.push(plain((token as Tokens.Blockquote).tokens).trim());
    else if (token.type === "html") {
      // Marp keeps presenter notes in HTML comments; directives ("_class: lead") are skipped.
      const comment = /<!--([\s\S]*?)-->/.exec(token.text)?.[1]?.trim();
      if (comment && !/^_?[a-zA-Z]+\s*:/.test(comment)) notes.push(comment);
    }
  }
  const lines = bullets.filter((line) => line && !/^!\[/.test(line));
  const note = notes.join("\n") || undefined;
  // An opening with a few short lines (who, for whom, when) is the title slide.
  if (first && !tables.length && lines.length <= 4 && lines.every((line) => line.length <= 120)) {
    return [{ layout: "title", title: title || lines.shift() || "", subtitle: lines.join("\n") || subtitle, notes: note }];
  }
  const tableOf = (table: Tokens.Table) => ({ header: table.header.map((cell) => plain(cell.tokens, cell.text).trim()), rows: table.rows.map((row) => row.map((cell) => plain(cell.tokens, cell.text).trim())) });
  // A table with a line or two around it: one slide, the lines above the table.
  if (tables.length === 1 && lines.length <= 2 && lines.join(" ").length <= 240) {
    return [{ layout: "table", title, subtitle: lines.join(" ") || undefined, table: tableOf(tables[0]!), notes: note }];
  }
  const slides: DeckSlide[] = [];
  for (let i = 0; i < Math.max(lines.length, tables.length ? 0 : 1); i += MAX_BULLETS) {
    slides.push({ layout: "bullets", title: i ? `${title} (lanjutan)` : title, bullets: lines.slice(i, i + MAX_BULLETS), notes: i ? undefined : note });
  }
  for (const table of tables) {
    slides.push({
      layout: "table",
      title: slides.length ? `${title} · tabel` : title,
      table: tableOf(table),
      notes: slides.length ? undefined : note,
    });
  }
  return slides.filter((slide) => slide.title || slide.bullets?.length || slide.table);
}

/** The slides of a result, and where they came from; null when it has nothing to make slides of. */
export function deckOf(markdown: string, fallbackTitle: string): { deck: Deck; source: DeckSource } | null {
  const block = DECK_BLOCK.exec(markdown)?.[3];
  if (block) {
    try {
      const deck = normalizeDeck(JSON.parse(block), fallbackTitle);
      if (deck) return { deck, source: "deck" };
    } catch {
      // A broken block (cut short, invalid JSON): the result's other forms are tried.
    }
  }
  for (const token of marked.lexer(markdown)) {
    if (token.type !== "code" || !/^\s*-{3}\s*\n[\s\S]*?marp:\s*true/.test(token.text)) continue;
    const body = token.text.replace(/^\s*---\s*\n[\s\S]*?\n---\s*\n/, "");
    const slides = body.split(/^\s*---\s*$/m).map((chunk: string) => chunk.trim()).filter(Boolean).flatMap((chunk: string, index: number) => slideFromMarkdown(chunk, index === 0)).slice(0, MAX_SLIDES);
    if (slides.length) return { deck: { title: slides[0]!.title || fallbackTitle, slides }, source: "marp" };
  }
  const sections = withoutDeck(markdown).split(/^(?=## )/m);
  if (sections.filter((section) => section.startsWith("## ")).length < 2) return null;
  const [intro, ...rest] = sections;
  const opening = marked.lexer(intro ?? "").find((token): token is Tokens.Heading => token.type === "heading" && token.depth === 1);
  const title = opening ? plain(opening.tokens, opening.text).trim() : fallbackTitle;
  const lead = marked.lexer(intro ?? "").find((token): token is Tokens.Paragraph => token.type === "paragraph");
  const slides: DeckSlide[] = [{ layout: "title", title, subtitle: lead ? plain(lead.tokens, lead.text).trim().slice(0, 200) : undefined }];
  for (const section of rest) slides.push(...slideFromMarkdown(section));
  return { deck: { title, slides: slides.slice(0, MAX_SLIDES) }, source: "headings" };
}

/* ---------- Making the .pptx ---------- */

export interface DeckTheme { primary: string; secondary: string; font: string; brand?: string }

const hex = (color: string | undefined, fallback: string) => (color && /^#?[0-9a-fA-F]{6}$/.test(color) ? color.replace("#", "").toUpperCase() : fallback);

/** The brand's first two colours and first font; a neutral blue theme without a brand. */
export function themeOf(brand: { name: string; colors: string[]; fonts: string } | null): DeckTheme {
  const font = brand?.fonts.split(/[,;/]/)[0]?.replace(/\(.*?\)/g, "").trim();
  return {
    primary: hex(brand?.colors[0], "1F6FEB"),
    secondary: hex(brand?.colors[1], "0B1F3A"),
    font: font && font.length <= 40 ? font : "Calibri",
    brand: brand?.name,
  };
}

const INK = "1F2328";
const MUTED = "6B7280";
const W = 13.333;

export async function presentation(deck: Deck, theme: DeckTheme): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  pptx.company = theme.brand ?? "Digdaya";
  pptx.author = "Naya";
  const base = { fontFace: theme.font, color: INK };
  const total = deck.slides.length;

  deck.slides.forEach((item, index) => {
    const slide = pptx.addSlide();
    const footer = () => {
      slide.addText(`${theme.brand ? `${theme.brand} · ` : ""}${index + 1}/${total}`, { ...base, x: 0.5, y: 7.0, w: W - 1, h: 0.3, fontSize: 10, color: MUTED, align: "right" });
    };
    const heading = (text: string) => {
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.18, h: 7.5, fill: { color: theme.primary }, line: { color: theme.primary } });
      slide.addText(text, { ...base, x: 0.6, y: 0.35, w: W - 1.2, h: 0.9, fontSize: 28, bold: true, color: theme.secondary, fit: "shrink", valign: "middle" });
    };
    const bulletBox = (lines: string[], x: number, y: number, w: number, h: number, size = 18) =>
      slide.addText(
        lines.map((line) => {
          const depth = Math.floor((/^ */.exec(line)?.[0].length ?? 0) / 2);
          return { text: line.trim(), options: { bullet: { indent: 18 }, indentLevel: depth, breakLine: true } };
        }),
        { ...base, x, y, w, h, fontSize: size, valign: "top", paraSpaceAfter: 8, fit: "shrink" },
      );

    switch (item.layout) {
      case "title":
        slide.background = { color: theme.primary };
        slide.addText(item.title || deck.title, { ...base, x: 0.8, y: 2.2, w: W - 1.6, h: 1.6, fontSize: 40, bold: true, color: "FFFFFF", fit: "shrink", valign: "bottom" });
        if (item.subtitle || (index === 0 && deck.subtitle)) slide.addText(item.subtitle ?? deck.subtitle ?? "", { ...base, x: 0.8, y: 3.9, w: W - 1.6, h: 1.0, fontSize: 20, color: "FFFFFF", valign: "top", fit: "shrink" });
        if (theme.brand) slide.addText(theme.brand, { ...base, x: 0.8, y: 6.6, w: W - 1.6, h: 0.4, fontSize: 12, color: "FFFFFF" });
        break;
      case "section":
        slide.background = { color: theme.secondary };
        slide.addShape(pptx.ShapeType.rect, { x: 0.8, y: 3.0, w: 1.2, h: 0.08, fill: { color: theme.primary }, line: { color: theme.primary } });
        slide.addText(item.title, { ...base, x: 0.8, y: 3.2, w: W - 1.6, h: 1.2, fontSize: 34, bold: true, color: "FFFFFF", fit: "shrink" });
        if (item.subtitle) slide.addText(item.subtitle, { ...base, x: 0.8, y: 4.4, w: W - 1.6, h: 0.8, fontSize: 18, color: "FFFFFF" });
        break;
      case "two_column": {
        heading(item.title);
        [item.left, item.right].forEach((col, i) => {
          if (!col) return;
          const x = i === 0 ? 0.6 : W / 2 + 0.2;
          const w = W / 2 - 0.8;
          if (col.heading) slide.addText(col.heading, { ...base, x, y: 1.45, w, h: 0.5, fontSize: 20, bold: true, color: theme.primary });
          bulletBox(col.bullets, x, col.heading ? 2.0 : 1.5, w, 4.8, 16);
        });
        footer();
        break;
      }
      case "table": {
        heading(item.title);
        if (item.subtitle) slide.addText(item.subtitle, { ...base, x: 0.6, y: 1.2, w: W - 1.2, h: 0.5, fontSize: 14, color: MUTED, fit: "shrink" });
        const header = item.table?.header ?? [];
        const rows = item.table?.rows ?? [];
        const width = Math.max(header.length, ...rows.map((row) => row.length), 1);
        const pad = (row: string[]) => Array.from({ length: width }, (_, i) => row[i] ?? "");
        slide.addTable(
          [
            pad(header).map((text) => ({ text, options: { bold: true, color: "FFFFFF", fill: { color: theme.primary } } })),
            ...rows.map((row, r) => pad(row).map((text) => ({ text, options: { fill: { color: r % 2 ? "F4F5F7" : "FFFFFF" } } }))),
          ],
          { ...base, x: 0.6, y: item.subtitle ? 1.8 : 1.45, w: W - 1.2, fontSize: 12, border: { type: "solid", pt: 0.5, color: "D0D7DE" }, valign: "middle", autoPage: true, autoPageRepeatHeader: true, autoPageSlideStartY: 1.45 },
        );
        footer();
        break;
      }
      case "stats": {
        heading(item.title);
        const stats = item.stats ?? [];
        const w = (W - 1.2 - (stats.length - 1) * 0.3) / Math.max(stats.length, 1);
        stats.forEach((stat, i) => {
          const x = 0.6 + i * (w + 0.3);
          slide.addShape(pptx.ShapeType.roundRect, { x, y: 2.2, w, h: 2.6, fill: { color: "F4F5F7" }, line: { color: "F4F5F7" }, rectRadius: 0.1 });
          slide.addText(stat.value, { ...base, x, y: 2.4, w, h: 1.3, fontSize: 40, bold: true, color: theme.primary, align: "center", fit: "shrink" });
          slide.addText(stat.label, { ...base, x: x + 0.2, y: 3.7, w: w - 0.4, h: 0.9, fontSize: 14, color: MUTED, align: "center", valign: "top", fit: "shrink" });
        });
        if (item.bullets?.length) bulletBox(item.bullets, 0.6, 5.1, W - 1.2, 1.7, 14);
        footer();
        break;
      }
      case "quote":
        slide.addText(`“${item.quote ?? item.title}”`, { ...base, x: 1.2, y: 1.8, w: W - 2.4, h: 3.2, fontSize: 30, italic: true, color: theme.secondary, align: "center", valign: "middle", fit: "shrink" });
        if (item.quote && item.title) slide.addText(item.title, { ...base, x: 1.2, y: 5.2, w: W - 2.4, h: 0.6, fontSize: 16, color: MUTED, align: "center" });
        footer();
        break;
      default:
        heading(item.title);
        if (item.subtitle) slide.addText(item.subtitle, { ...base, x: 0.6, y: 1.2, w: W - 1.2, h: 0.5, fontSize: 16, color: MUTED });
        bulletBox(item.bullets ?? [], 0.6, item.subtitle ? 1.8 : 1.45, W - 1.2, item.subtitle ? 5.0 : 5.35);
        footer();
    }
    if (item.notes) slide.addNotes(item.notes);
  });

  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}
