// Facebook Page publishing (Graph API): reels through the Reels Publishing API, image posts through
// /<page>/photos. Unlike Instagram, Facebook takes the file as an upload from the API itself, so it
// needs no public address. A Page access token with
// pages_show_list, pages_read_engagement and pages_manage_posts is required.

const GRAPH = "https://graph.facebook.com";
const UPLOAD = "https://rupload.facebook.com/video-upload";
const VERSION = process.env.FACEBOOK_GRAPH_VERSION ?? "v24.0";
/** How long Facebook may take to process and publish a reel. */
const PROCESS_TIMEOUT_MS = 15 * 60_000;
const POLL_MS = 10_000;

export class FacebookError extends Error {}

type GraphError = { error?: { message?: string; error_user_msg?: string; code?: number } };

async function graph<T>(path: string, token: string, init: { method?: "GET" | "POST"; params?: Record<string, string> } = {}): Promise<T> {
  const url = `${GRAPH}/${VERSION}${path}`;
  const params = new URLSearchParams({ ...init.params, access_token: token });
  let response: Response;
  try {
    // POST carries the token in the body, so it never lands in a URL (or a proxy's log).
    response = init.method === "POST"
      ? await fetch(url, { method: "POST", body: params, signal: AbortSignal.timeout(30_000) })
      : await fetch(`${url}?${params}`, { signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new FacebookError("Facebook tidak bisa dihubungi. Coba lagi nanti.");
  }
  const data = (await response.json().catch(() => ({}))) as T & GraphError;
  if (!response.ok || data.error) throw graphError(data.error, response.status);
  return data;
}

function graphError(error: GraphError["error"], status: number): FacebookError {
  if (error?.code === 190) return new FacebookError("Access token Facebook tidak berlaku lagi. Hubungkan ulang Page-nya.");
  return new FacebookError(`Facebook menolak: ${error?.error_user_msg || error?.message || `HTTP ${status}`}`);
}

/** The Page a token belongs to. A user token is refused: only a Page token can post as the Page. */
export async function facebookPage(token: string): Promise<{ pageId: string; name: string }> {
  // `category` exists only on Pages, so a user token fails here instead of posting to nowhere.
  const page = await graph<{ id?: string; name?: string; category?: string }>("/me", token, { params: { fields: "id,name,category" } }).catch((error: FacebookError) => {
    throw /nonexisting field \(category\)/i.test(error.message) ? new FacebookError("Ini token akun pribadi. Pakai Page access token dari Page Facebook-nya.") : error;
  });
  if (!page.id) throw new FacebookError("Token ini tidak mengenali Page Facebook mana pun.");
  return { pageId: page.id, name: page.name ?? "" };
}

type Phase = { status?: string; error?: { message?: string } };
type VideoStatus = {
  status?: { video_status?: string; uploading_phase?: Phase; processing_phase?: Phase; publishing_phase?: Phase & { publish_status?: string } };
};

const isDone = (status?: string) => status === "complete" || status === "completed";

/**
 * Posts a reel to a Page: opens an upload session, uploads the MP4, publishes it with the caption,
 * then waits until Facebook has processed and published it. Returns the video id and its link.
 */
export async function publishPageReel(input: { pageId: string; token: string; file: Blob; caption: string }, sleep = Bun.sleep): Promise<{ mediaId: string; permalink: string | null }> {
  const { pageId, token } = input;
  const session = await graph<{ video_id: string }>(`/${pageId}/video_reels`, token, { method: "POST", params: { upload_phase: "start" } });
  let uploaded: Response;
  try {
    uploaded = await fetch(`${UPLOAD}/${VERSION}/${session.video_id}`, {
      method: "POST",
      headers: { authorization: `OAuth ${token}`, offset: "0", file_size: String(input.file.size), "content-type": "application/octet-stream" },
      body: input.file,
      signal: AbortSignal.timeout(10 * 60_000),
    });
  } catch {
    throw new FacebookError("Upload video ke Facebook terputus. Coba lagi nanti.");
  }
  const upload = (await uploaded.json().catch(() => ({}))) as { success?: boolean } & GraphError;
  if (!uploaded.ok || !upload.success) throw graphError(upload.error, uploaded.status);
  await graph(`/${pageId}/video_reels`, token, {
    method: "POST",
    params: { upload_phase: "finish", video_id: session.video_id, video_state: "PUBLISHED", description: input.caption },
  });
  const deadline = Date.now() + PROCESS_TIMEOUT_MS;
  for (;;) {
    const { status } = await graph<VideoStatus>(`/${session.video_id}`, token, { params: { fields: "status" } });
    const failed = [status?.uploading_phase, status?.processing_phase, status?.publishing_phase].find((phase) => phase?.status === "error" || phase?.error?.message);
    if (failed || ["error", "expired", "upload_failed"].includes(status?.video_status ?? "")) {
      throw new FacebookError(`Facebook gagal memproses video${failed?.error?.message ? `: ${failed.error.message}` : "."}`);
    }
    if (isDone(status?.publishing_phase?.status) || status?.publishing_phase?.publish_status === "published") break;
    if (Date.now() > deadline) throw new FacebookError("Facebook terlalu lama memproses video. Cek Page-nya sebelum mencoba lagi.");
    await sleep(POLL_MS);
  }
  // The reel is up; a missing link is no reason to call it failed.
  const link = await graph<{ permalink_url?: string }>(`/${session.video_id}`, token, { params: { fields: "permalink_url" } })
    .then((data) => data.permalink_url ?? null)
    .catch(() => null);
  const permalink = link ? (link.startsWith("http") ? link : `https://www.facebook.com${link}`) : `https://www.facebook.com/reel/${session.video_id}`;
  return { mediaId: session.video_id, permalink };
}

/** Posts an image to the Page's feed with its caption (`/<page>/photos`, the file uploaded from here). */
export async function publishPagePhoto(input: { pageId: string; token: string; file: Blob; caption: string }): Promise<{ mediaId: string; permalink: string | null }> {
  const form = new FormData();
  form.set("source", input.file, "post.jpg");
  form.set("message", input.caption);
  form.set("published", "true");
  form.set("access_token", input.token);
  let response: Response;
  try {
    response = await fetch(`${GRAPH}/${VERSION}/${input.pageId}/photos`, { method: "POST", body: form, signal: AbortSignal.timeout(5 * 60_000) });
  } catch {
    throw new FacebookError("Upload gambar ke Facebook terputus. Coba lagi nanti.");
  }
  const data = (await response.json().catch(() => ({}))) as { id?: string; post_id?: string } & GraphError;
  if (!response.ok || data.error || !data.id) throw graphError(data.error, response.status);
  return { mediaId: data.post_id ?? data.id, permalink: `https://www.facebook.com/${data.post_id ?? data.id}` };
}
