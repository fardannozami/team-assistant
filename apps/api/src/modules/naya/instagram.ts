import { timingSafeEqual } from "node:crypto";
import { signValue } from "../../lib/secrets.js";

// Instagram publishing (Instagram API with Instagram Login, graph.instagram.com): reels and image
// posts. Meta fetches the MP4 or JPEG itself from `video_url`/`image_url`, so the API hands it a
// signed link that works for a short while without signing in (API_PUBLIC_URL must be the API's
// public address). Instagram takes only JPEG for images.

const GRAPH = "https://graph.instagram.com";
const VERSION = process.env.INSTAGRAM_GRAPH_VERSION ?? "v24.0";
/** How long Meta may take to fetch the MP4 from the signed link. */
const LINK_TTL_MS = 2 * 60 * 60_000;
/** How long Meta may take to process a reel before it is published. */
const PROCESS_TIMEOUT_MS = 15 * 60_000;
const POLL_MS = 10_000;

export class InstagramError extends Error {}

/** The API's public address, without a trailing slash; null when unset (posting is then off). */
export function apiPublicUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = (env.API_PUBLIC_URL ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\//.test(url) ? url : null;
}

/* ---------- signed links to a reel's MP4 ---------- */

const signed = (id: string, exp: number) => signValue(`naya-video:${id}:${exp}`);

export async function signedVideoUrl(base: string, id: string, now = Date.now()): Promise<string> {
  const exp = now + LINK_TTL_MS;
  return `${base}/naya/videos/${id}/public?exp=${exp}&sig=${await signed(id, exp)}`;
}

export async function validVideoSignature(id: string, exp: string | undefined, sig: string | undefined, now = Date.now()): Promise<boolean> {
  const expires = Number(exp);
  if (!Number.isSafeInteger(expires) || expires < now || !sig || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const expected = Buffer.from(await signed(id, expires), "hex");
  const given = Buffer.from(sig, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/* ---------- Graph API ---------- */

type GraphError = { error?: { message?: string; error_user_msg?: string; code?: number } };

async function graph<T>(path: string, token: string, init: { method?: "GET" | "POST"; params?: Record<string, string> } = {}): Promise<T> {
  const url = new URL(path.startsWith("/refresh_access_token") ? `${GRAPH}${path}` : `${GRAPH}/${VERSION}${path}`);
  const params = new URLSearchParams({ ...init.params, access_token: token });
  let response: Response;
  try {
    // POST carries the token in the body, so it never lands in a URL (or a proxy's log).
    response = init.method === "POST"
      ? await fetch(url, { method: "POST", body: params, signal: AbortSignal.timeout(30_000) })
      : await fetch(`${url}?${params}`, { signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new InstagramError("Instagram tidak bisa dihubungi. Coba lagi nanti.");
  }
  const data = (await response.json().catch(() => ({}))) as T & GraphError;
  if (!response.ok || data.error) {
    const error = data.error;
    if (error?.code === 190) throw new InstagramError("Access token Instagram tidak berlaku lagi. Hubungkan ulang akunnya.");
    throw new InstagramError(`Instagram menolak: ${error?.error_user_msg || error?.message || `HTTP ${response.status}`}`);
  }
  return data;
}

/** The professional account a token belongs to. `userId` is the id content is published under. */
export async function instagramAccount(token: string): Promise<{ userId: string; username: string }> {
  const me = await graph<{ user_id?: string | number; id?: string; username?: string }>("/me", token, { params: { fields: "user_id,username" } });
  const userId = String(me.user_id ?? me.id ?? "");
  if (!userId) throw new InstagramError("Token ini tidak mengenali akun Instagram mana pun.");
  return { userId, username: me.username ?? "" };
}

/** A fresh long-lived token (another 60 days). Meta refreshes only tokens at least 24 hours old. */
export async function refreshInstagramToken(token: string): Promise<string> {
  const data = await graph<{ access_token?: string }>("/refresh_access_token", token, { params: { grant_type: "ig_refresh_token" } });
  if (!data.access_token) throw new InstagramError("Instagram tidak memberi token baru.");
  return data.access_token;
}

/**
 * Posts a reel: a media container from the video's URL, waits for Meta to process it, publishes it,
 * and returns the post's id and link.
 */
export function publishReel(input: { userId: string; token: string; videoUrl: string; caption: string }, sleep = Bun.sleep): Promise<{ mediaId: string; permalink: string | null }> {
  return publish(input.userId, input.token, { media_type: "REELS", video_url: input.videoUrl, caption: input.caption, share_to_feed: "true" }, "video", sleep);
}

/** Posts a single image (a JPEG at `imageUrl`) to the feed with its caption, the same way as a reel. */
export function publishImage(input: { userId: string; token: string; imageUrl: string; caption: string }, sleep = Bun.sleep): Promise<{ mediaId: string; permalink: string | null }> {
  return publish(input.userId, input.token, { image_url: input.imageUrl, caption: input.caption }, "gambar", sleep);
}

async function publish(userId: string, token: string, params: Record<string, string>, what: string, sleep: (ms: number) => Promise<unknown>): Promise<{ mediaId: string; permalink: string | null }> {
  const container = await graph<{ id: string }>(`/${userId}/media`, token, { method: "POST", params });
  const deadline = Date.now() + PROCESS_TIMEOUT_MS;
  for (;;) {
    const { status_code: code, status } = await graph<{ status_code?: string; status?: string }>(`/${container.id}`, token, { params: { fields: "status_code,status" } });
    if (code === "FINISHED") break;
    if (code === "ERROR" || code === "EXPIRED") throw new InstagramError(`Instagram gagal memproses ${what}${status ? `: ${status}` : "."}`);
    if (Date.now() > deadline) throw new InstagramError(`Instagram terlalu lama memproses ${what}. Coba posting lagi.`);
    await sleep(POLL_MS);
  }
  const media = await graph<{ id: string }>(`/${userId}/media_publish`, token, { method: "POST", params: { creation_id: container.id } });
  // The post is up; a missing link is no reason to call it failed.
  const permalink = await graph<{ permalink?: string }>(`/${media.id}`, token, { params: { fields: "permalink" } })
    .then((data) => data.permalink ?? null)
    .catch(() => null);
  return { mediaId: media.id, permalink };
}
