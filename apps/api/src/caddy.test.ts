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
});
