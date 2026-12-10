import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function v4ToInt(ip: string) {
  return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

// Loopback, private, link-local (cloud metadata), CGNAT, benchmarking,
// multicast and reserved ranges.
const PRIVATE_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
];

/** The 8 hextets of a valid IPv6 address (a trailing dotted IPv4 counts as two). */
function v6Groups(ip: string): number[] {
  let text = ip;
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const n = v4ToInt(dotted[1]!);
    text = `${text.slice(0, -dotted[1]!.length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const parse = (part?: string) => (part ? part.split(":").map((g) => parseInt(g, 16)) : []);
  const left = parse(head);
  const right = parse(tail);
  return tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill(0), ...right];
}

/**
 * The IPv4 address an IPv6 one carries: IPv4-mapped (::ffff:0:0/96, which the URL parser writes
 * in hex, e.g. ::ffff:7f00:1), IPv4-compatible (::/96) or NAT64 (64:ff9b::/96). Null otherwise.
 */
function embeddedV4(ip: string): string | null {
  const g = v6Groups(ip);
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  const mapped = zeros(0, 5) && g[5] === 0xffff;
  const compatible = zeros(0, 6);
  const nat64 = g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6);
  if (!mapped && !compatible && !nat64) return null;
  return [g[6]! >> 8, g[6]! & 0xff, g[7]! >> 8, g[7]! & 0xff].join(".");
}

/** True for addresses a server-side request must never reach. */
export function isNonPublicAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(ip) === 4) {
    const n = v4ToInt(ip);
    return PRIVATE_V4.some(([base, bits]) => (n >>> (32 - bits)) === (v4ToInt(base) >>> (32 - bits)));
  }
  if (isIP(ip) === 6) {
    const v4 = embeddedV4(ip);
    if (v4) return isNonPublicAddress(v4);
    const g = v6Groups(ip);
    // 6to4 (2002::/16) tunnels to the IPv4 address in its next two hextets.
    if (g[0] === 0x2002) return isNonPublicAddress([g[1]! >> 8, g[1]! & 0xff, g[2]! >> 8, g[2]! & 0xff].join("."));
    // Teredo (2001::/32) and local-use NAT64 (64:ff9b:1::/48) hide where they lead.
    if (g[0] === 0x2001 && g[1] === 0) return true;
    if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true;
    return ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89a-f]/.test(ip) || /^ff/.test(ip);
  }
  return true;
}

/** The addresses `hostname` resolves to; throws unless every one of them is public. */
async function publicAddresses(hostname: string): Promise<{ address: string; family: number }[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => isNonPublicAddress(a.address))) {
    throw new Error(`${hostname} does not resolve to a public address`);
  }
  return addresses;
}

/**
 * Throws unless every address `hostname` resolves to is public. Checked when
 * a URL is saved; requests go through publicFetch, which checks again.
 */
export async function assertPublicHost(hostname: string): Promise<void> {
  await publicAddresses(hostname);
}

/**
 * fetch() to a public host only. The host is resolved once, checked, and the request goes to that
 * very address (Host header and TLS name kept), so DNS cannot answer public to the check and
 * internal to the connection (DNS rebinding). Redirects are never followed here ("error" unless
 * the caller asks for "manual" and checks each hop itself).
 */
export async function publicFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input);
  const [{ address, family }] = (await publicAddresses(url.hostname)) as [{ address: string; family: number }];
  const pinned = new URL(url);
  pinned.hostname = family === 6 ? `[${address}]` : address;
  const headers = new Headers(init.headers);
  headers.set("host", url.host);
  return fetch(pinned, {
    ...init,
    headers,
    redirect: init.redirect === "manual" ? "manual" : "error",
    ...(url.protocol === "https:" ? { tls: { serverName: url.hostname.replace(/^\[|\]$/g, "") } } : {}),
  } as RequestInit);
}
