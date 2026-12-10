/**
 * docker/Caddyfile sends daily.digdaya.co's API paths to the API and everything else to the web
 * container. A route added to the API but not to that list answers with the web app's 404 in
 * production (this happened to /audit-logs), so every app.route() must be in the list.
 */
import { describe, expect, test } from "bun:test";

const read = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

describe("Caddyfile", () => {
  test("daily.digdaya.co sends every API route to the API", async () => {
    const routes = [...(await read("./index.ts")).matchAll(/app\.route\("(\/[^"]+)"/g)].map((m) => m[1]!);
    expect(routes.length).toBeGreaterThan(10);

    const caddyfile = await read("../../../docker/Caddyfile");
    const daily = caddyfile.slice(caddyfile.indexOf("daily.digdaya.co {"), caddyfile.indexOf("naya.digdaya.co {"));
    const list = /@api path((?:[^\n]*\\\n)+[^\n]*)/.exec(daily)?.[1] ?? "";
    const paths = new Set(list.split(/[\s\\]+/).filter(Boolean));

    expect(routes.filter((route) => !paths.has(route) || !paths.has(`${route}/*`))).toEqual([]);
  });

  test("both sites drop the internal token from internet requests", async () => {
    const caddyfile = await read("../../../docker/Caddyfile");
    for (const site of ["daily.digdaya.co {", "naya.digdaya.co {"]) {
      const start = caddyfile.indexOf(site);
      const block = caddyfile.slice(start, caddyfile.indexOf("\n}\n", start));
      expect(block).toContain("request_header -X-Internal-Token");
      expect(block).toContain("Content-Security-Policy");
    }
  });

  test("naya's CSP allows exactly the inline theme script in its index.html", async () => {
    const html = await read("../../naya/index.html");
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(inline.length).toBe(1);
    const hash = new Bun.CryptoHasher("sha256").update(inline[0]!).digest("base64");
    const caddyfile = await read("../../../docker/Caddyfile");
    expect(caddyfile.slice(caddyfile.indexOf("naya.digdaya.co {"))).toContain(`'sha256-${hash}'`);
  });
});
