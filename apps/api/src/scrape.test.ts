/**
 * Web page scraping for the AI: HTML to readable text, and URLs the server must refuse.
 */
import { describe, expect, test } from "bun:test";
import { decodeEntities, extractPage, parseScrapeUrl, scrapePage } from "./lib/scrape.js";

describe("extractPage", () => {
  const html = `<!doctype html><html><head><title>Toko &amp; Kopi</title>
    <meta name="description" content="Kopi &quot;enak&quot; di Surabaya">
    <style>body{color:red}</style><script>alert(1)</script></head>
    <body><nav><a href="/menu">Menu</a> <a href="#top">Atas</a> <a href="mailto:a@b.c">Email</a></nav>
    <h1>Selamat datang</h1><p>Buka setiap hari<br>07.00&ndash;22.00</p>
    <ul><li>Espresso</li><li>Latte</li></ul>
    <script>document.write("x")</script><a href="https://example.org/x">Lainnya</a></body></html>`;
  const page = extractPage(html, "https://kopi.example/home");

  test("title, description and text", () => {
    expect(page.title).toBe("Toko & Kopi");
    expect(page.description).toBe('Kopi "enak" di Surabaya');
    expect(page.text).toContain("Selamat datang");
    expect(page.text).toContain("- Espresso\n- Latte");
    expect(page.text).not.toContain("alert");
    expect(page.text).not.toContain("document.write");
    expect(page.text).not.toContain("color:red");
  });

  test("links resolve against the page and skip anchors, mailto", () => {
    expect(page.links).toEqual([
      { text: "Menu", url: "https://kopi.example/menu" },
      { text: "Lainnya", url: "https://example.org/x" },
    ]);
  });

  test("numeric entities", () => {
    expect(decodeEntities("&#65;&#x42;&unknown;")).toBe("AB&unknown;");
  });
});

describe("parseScrapeUrl", () => {
  test("adds https to a bare host", () => {
    expect(parseScrapeUrl("example.com/a").toString()).toBe("https://example.com/a");
  });

  test("refuses other schemes and credentials", () => {
    expect(() => parseScrapeUrl("file:///etc/passwd")).toThrow();
    expect(() => parseScrapeUrl("ftp://example.com")).toThrow();
    expect(() => parseScrapeUrl("https://user:pass@example.com")).toThrow();
  });
});

describe("scrapePage", () => {
  test("refuses internal addresses before any request", async () => {
    for (const url of ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data", "http://[::1]:3000/", "http://10.0.0.5"]) {
      await expect(scrapePage(url)).rejects.toThrow("public address");
    }
  });
});
