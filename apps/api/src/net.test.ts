/**
 * SSRF guard: addresses a server-side request must never reach, in every IPv6 spelling of IPv4.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { isNonPublicAddress, publicFetch } from "./lib/net.js";

describe("isNonPublicAddress", () => {
  test("IPv4 ranges", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.16.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0"]) {
      expect(isNonPublicAddress(ip)).toBe(true);
    }
    expect(isNonPublicAddress("8.8.8.8")).toBe(false);
  });

  test("IPv4 embedded in IPv6, dotted or hex", () => {
    for (const ip of [
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "[::ffff:a9fe:a9fe]",
      "0:0:0:0:0:ffff:0a00:0001",
      "::7f00:1",
      "::127.0.0.1",
      "64:ff9b::7f00:1",
      "64:ff9b::169.254.169.254",
    ]) {
      expect(isNonPublicAddress(ip)).toBe(true);
    }
    expect(isNonPublicAddress("::ffff:808:808")).toBe(false);
    expect(isNonPublicAddress("64:ff9b::8.8.8.8")).toBe(false);
  });

  test("the URL parser's hex form is caught", () => {
    expect(isNonPublicAddress(new URL("http://[::ffff:127.0.0.1]/").hostname)).toBe(true);
  });

  test("IPv6 ranges", () => {
    for (const ip of ["::", "::1", "fc00::1", "fe80::1", "fec0::1", "ff02::1", "2001:0:4136:e378::1", "64:ff9b:1::a00:1"]) {
      expect(isNonPublicAddress(ip)).toBe(true);
    }
    expect(isNonPublicAddress("2001:4860:4860::8888")).toBe(false);
    expect(isNonPublicAddress("not an ip")).toBe(true);
  });
});

test("6to4 carries the IPv4 address it tunnels to", () => {
  expect(isNonPublicAddress("2002:7f00:1::1")).toBe(true);
  expect(isNonPublicAddress("2002:a9fe:a9fe::")).toBe(true);
  expect(isNonPublicAddress("2002:808:808::1")).toBe(false);
});

describe("publicFetch", () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  test("connects to the checked address, keeping the Host header and TLS name, and never follows redirects", async () => {
    const calls: { url: string; init: RequestInit & { tls?: { serverName?: string } } }[] = [];
    globalThis.fetch = (async (input: string | URL, init: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response("ok");
    }) as typeof fetch;
    await publicFetch("https://93.184.215.14:8443/a?b=1", { headers: { accept: "text/html" } });
    await publicFetch("http://[2606:2800:21f:cb07:6820:80da:af6b:8b2c]/", { redirect: "manual" });
    expect(calls[0]!.url).toBe("https://93.184.215.14:8443/a?b=1");
    expect(new Headers(calls[0]!.init.headers).get("host")).toBe("93.184.215.14:8443");
    expect(new Headers(calls[0]!.init.headers).get("accept")).toBe("text/html");
    expect(calls[0]!.init.tls?.serverName).toBe("93.184.215.14");
    expect(calls[0]!.init.redirect).toBe("error");
    expect(calls[1]!.init.redirect).toBe("manual");
    expect(calls[1]!.init.tls).toBeUndefined();
  });

  test("refuses a host that resolves to an internal address before any request", async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response("ok");
    }) as unknown as typeof fetch;
    for (const url of ["http://localhost:2375/containers/json", "https://127.0.0.1/", "http://[::ffff:a9fe:a9fe]/"]) {
      await expect(publicFetch(url)).rejects.toThrow("public address");
    }
    expect(called).toBe(false);
  });
});
