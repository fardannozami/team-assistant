/**
 * SSRF guard: addresses a server-side request must never reach, in every IPv6 spelling of IPv4.
 */
import { describe, expect, test } from "bun:test";
import { isNonPublicAddress } from "./lib/net.js";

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
    for (const ip of ["::", "::1", "fc00::1", "fe80::1", "ff02::1"]) expect(isNonPublicAddress(ip)).toBe(true);
    expect(isNonPublicAddress("2001:4860:4860::8888")).toBe(false);
    expect(isNonPublicAddress("not an ip")).toBe(true);
  });
});
