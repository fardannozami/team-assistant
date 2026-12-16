import { mkdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Hono, type Context } from "hono";
import { NAYA_PUBLISH_TARGETS, type NayaContentKind, nayaBrandPrompt, NAYA_VOICE_KEYS, NAYA_VOICE_PROVIDERS, nayaSees, nayaVideoFinishSchema, nayaVideoSchema, nayaVideoSettingsSchema, type NayaPublishTarget, type NayaVoiceProvider, type NayaWordPressPostStatus } from "@repo/shared";
import { createDbClient, nayaVideos, nayaVideoSettings, users, workspaceAiSettings } from "@repo/database";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { decryptSecret, encryptSecret } from "../../lib/secrets.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";
import { apiPublicUrl, instagramAccount, InstagramError, publishImage, publishReel, refreshInstagramToken, signedVideoUrl, validVideoSignature } from "./instagram.js";
import { FacebookError, facebookPage, publishPagePhoto, publishPageReel } from "./facebook.js";
import { publishArticle, wordpressAccount, wordpressBaseUrl, WordPressError } from "./wordpress.js";
import { findBrand } from "./brands.js";

// Konten: Owner/Admin queue a topic for a blog article, a social post or a reel; video-worker (Claude
// Code on the host, see video-worker/README.md) claims jobs with the internal token, makes them, and
// uploads the file here: an MP4 for a reel, a JPEG for a blog's cover or a post's image.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

/** Inside the API's data volume in production (/app/apps/api/data). */
const VIDEO_DIR = resolve(process.env.NAYA_VIDEO_DIR ?? "./data/videos");
const MAX_BYTES = 100 * 1024 * 1024;
/** Queued + running per workspace: each job is minutes of Claude (and, for a reel, TTS and rendering). */
const MAX_PENDING = 5;
/** A job running longer than this was left by a worker that died (the worker gives up at 45 min). */
const STALE_RUN_MS = 90 * 60_000;
/** Posting longer than this was cut off by an API restart (Meta gets 15 min to process). */
const STALE_POST_MS = 30 * 60_000;
/** Meta refreshes a long-lived token only once it is a day old; posting refreshes it after that. */
const TOKEN_REFRESH_MS = 24 * 60 * 60_000;
const UUID = /^[0-9a-f-]{36}$/i;

export const videosApi = new Hono();

const canMake = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), "videos")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};
const internalOnly = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (getActorRole(c) !== "internal") throw new HttpError(403, "Hanya untuk video-worker.");
  await next();
};
const worker = [requireInternalOrRole(), internalOnly] as const;

/** A reel is an MP4; a blog's cover and a post's image are a JPEG (the only image Instagram takes). */
const FILE_OF: Record<NayaContentKind, { ext: string; type: string; name: string; label: string }> = {
  reel: { ext: "mp4", type: "video/mp4", name: "reel", label: "Reel" },
  blog: { ext: "jpg", type: "image/jpeg", name: "blog", label: "Blog" },
  post: { ext: "jpg", type: "image/jpeg", name: "post", label: "Post" },
};
const fileOf = (kind: string) => FILE_OF[kind as NayaContentKind] ?? FILE_OF.reel;
const filePath = (id: string, kind: string) => join(VIDEO_DIR, `${id}.${fileOf(kind).ext}`);
/** Whether the bytes are what the kind's file must be: an MP4 (`ftyp` box) or a JPEG (FF D8 FF). */
function rightFile(kind: string, body: Uint8Array): boolean {
  if (fileOf(kind).ext === "jpg") return body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  return new TextDecoder().decode(body.subarray(4, 8)) === "ftyp";
}

function videoId(c: Context): string {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw new HttpError(404, "Video tidak ditemukan.");
  return id;
}

async function findVideo(workspaceId: string, id: string) {
  const [row] = await db.select().from(nayaVideos).where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos.id, id))).limit(1);
  if (!row) throw new HttpError(404, "Video tidak ditemukan.");
  return row;
}

type KeyedProvider = keyof typeof NAYA_VOICE_KEYS;
/** Each keyed provider's encrypted key and hint columns. */
const KEY_COLUMNS = {
  heygen: { key: "heygenApiKey", hint: "heygenApiKeyHint" },
  google: { key: "googleApiKey", hint: "googleApiKeyHint" },
  elevenlabs: { key: "elevenlabsApiKey", hint: "elevenlabsApiKeyHint" },
} as const satisfies Record<KeyedProvider, { key: keyof typeof nayaVideoSettings.$inferSelect; hint: keyof typeof nayaVideoSettings.$inferSelect }>;
const KEYED = Object.keys(KEY_COLUMNS) as KeyedProvider[];
const isKeyed = (provider: string): provider is KeyedProvider => provider in KEY_COLUMNS;

async function settingsRow(workspaceId: string) {
  const [row] = await db.select().from(nayaVideoSettings).where(eq(nayaVideoSettings.workspaceId, workspaceId)).limit(1);
  return row;
}

/** Gemini TTS has no key of its own here: it uses the workspace's AI key while that is a Gemini key. */
async function geminiKey(workspaceId: string) {
  const [row] = await db
    .select({ apiKey: workspaceAiSettings.apiKey, hint: workspaceAiSettings.apiKeyHint })
    .from(workspaceAiSettings)
    .where(and(eq(workspaceAiSettings.workspaceId, workspaceId), eq(workspaceAiSettings.provider, "gemini")))
    .limit(1);
  return row;
}

/**
 * The voice the worker should use: the chosen provider, the voice and that provider's key, decrypted.
 * null when the provider needs a key that is not set or can no longer be read. Edge TTS needs none;
 * Gemini's comes from the AI settings.
 */
async function voiceOf(workspaceId: string): Promise<{ provider: NayaVoiceProvider; gender: string; apiKey: string | null } | null> {
  const row = await settingsRow(workspaceId);
  const provider = (NAYA_VOICE_PROVIDERS as readonly string[]).includes(row?.voiceProvider ?? "") ? (row!.voiceProvider as NayaVoiceProvider) : "edge";
  const gender = row?.voiceGender ?? "female";
  if (provider === "edge") return { provider, gender, apiKey: null };
  const encrypted = provider === "gemini" ? (await geminiKey(workspaceId))?.apiKey : row?.[KEY_COLUMNS[provider].key];
  if (!encrypted) return null;
  try {
    return { provider, gender, apiKey: await decryptSecret(encrypted) };
  } catch {
    console.warn(`naya videos: ${provider} key of workspace ${workspaceId} cannot be decrypted (ENCRYPTION_KEY changed?)`);
    return null;
  }
}

async function settingsOf(workspaceId: string) {
  const [row] = await db
    .select({ settings: nayaVideoSettings, updatedBy: users.name })
    .from(nayaVideoSettings)
    .leftJoin(users, eq(users.id, nayaVideoSettings.updatedBy))
    .where(eq(nayaVideoSettings.workspaceId, workspaceId))
    .limit(1);
  const settings = row?.settings;
  const gemini = await geminiKey(workspaceId);
  const keys = {
    ...Object.fromEntries(KEYED.map((provider) => {
      const hint = settings?.[KEY_COLUMNS[provider].hint] ?? null;
      return [provider, { configured: Boolean(hint), hint }];
    })) as Record<KeyedProvider, { configured: boolean; hint: string | null }>,
    // Read-only here: it is set (and removed) in the AI settings.
    gemini: { configured: Boolean(gemini), hint: gemini?.hint ?? null },
  };
  return {
    voiceProvider: (settings?.voiceProvider ?? "edge") as NayaVoiceProvider,
    voiceGender: settings?.voiceGender ?? "female",
    keys,
    instagram: {
      connected: Boolean(settings?.instagramAccessToken),
      account: settings?.instagramUsername ?? null,
      hint: settings?.instagramAccessTokenHint ?? null,
      autoPost: settings?.instagramAutoPost ?? false,
      // Meta fetches the MP4 from the API's public address; without it nothing can be posted.
      available: apiPublicUrl() !== null,
    },
    facebook: {
      connected: Boolean(settings?.facebookPageToken),
      account: settings?.facebookPageName ?? null,
      hint: settings?.facebookPageTokenHint ?? null,
      autoPost: settings?.facebookAutoPost ?? false,
      // The MP4 is uploaded from here, so Facebook needs no public address.
      available: true,
    },
    wordpress: {
      connected: Boolean(settings?.wordpressAppPassword),
      account: settings?.wordpressSiteName ?? null,
      hint: settings?.wordpressAppPasswordHint ?? null,
      autoPost: settings?.wordpressAutoPost ?? false,
      // The cover is uploaded from here too.
      available: true,
      url: settings?.wordpressUrl ?? null,
      username: settings?.wordpressUsername ?? null,
      postStatus: (settings?.wordpressPostStatus ?? "draft") as NayaWordPressPostStatus,
    },
    updatedAt: settings?.updatedAt ?? null,
    updatedBy: row?.updatedBy ?? null,
  };
}

/* ---------- Owner/Admin ---------- */

// Settings come before "/:id" so "settings" is never read as a video id.
videosApi.get("/settings", requireRole(), canMake, async (c) => c.json(await settingsOf(getWorkspaceId(c))));

/** Provider, voice and bring-your-own keys, any of them at a time. Keys are never sent back, only their last 4 characters. */
videosApi.put("/settings", requireRole(), canMake, async (c) => {
  const input = parseWith(nayaVideoSettingsSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  const values: Partial<typeof nayaVideoSettings.$inferInsert> = { updatedBy: actorId, updatedAt: new Date() };
  if (input.voiceProvider) values.voiceProvider = input.voiceProvider;
  if (input.voiceGender) values.voiceGender = input.voiceGender;
  const keysSet: KeyedProvider[] = [];
  for (const provider of KEYED) {
    const key = input[NAYA_VOICE_KEYS[provider]];
    if (!key) continue;
    values[KEY_COLUMNS[provider].key] = await encryptSecret(key);
    values[KEY_COLUMNS[provider].hint] = key.slice(-4);
    keysSet.push(provider);
  }
  let instagram: string | undefined;
  if (input.instagramAccessToken) {
    const account = await instagramAccount(input.instagramAccessToken).catch((error) => {
      throw error instanceof InstagramError ? new HttpError(400, error.message) : error;
    });
    values.instagramAccessToken = await encryptSecret(input.instagramAccessToken);
    values.instagramAccessTokenHint = input.instagramAccessToken.slice(-4);
    values.instagramUserId = account.userId;
    values.instagramUsername = account.username;
    values.instagramTokenRefreshedAt = new Date();
    instagram = account.username;
  }
  let facebook: string | undefined;
  if (input.facebookPageToken) {
    const page = await facebookPage(input.facebookPageToken).catch((error) => {
      throw error instanceof FacebookError ? new HttpError(400, error.message) : error;
    });
    values.facebookPageToken = await encryptSecret(input.facebookPageToken);
    values.facebookPageTokenHint = input.facebookPageToken.slice(-4);
    values.facebookPageId = page.pageId;
    values.facebookPageName = page.name;
    facebook = page.name;
  }
  let wordpress: string | undefined;
  const current = input.instagramAutoPost || input.facebookAutoPost || input.wordpressAutoPost || input.wordpressPostStatus ? await settingsRow(workspaceId) : undefined;
  if (input.wordpressUrl && input.wordpressUsername && input.wordpressAppPassword) {
    const postStatus = input.wordpressPostStatus ?? ((current?.wordpressPostStatus ?? "draft") as NayaWordPressPostStatus);
    const site = await wordpressChecked(async () => ({ url: wordpressBaseUrl(input.wordpressUrl!), username: input.wordpressUsername!, password: input.wordpressAppPassword! }));
    const account = await wordpressChecked(() => wordpressAccount(site, postStatus));
    values.wordpressUrl = site.url;
    values.wordpressUsername = site.username;
    values.wordpressAppPassword = await encryptSecret(site.password);
    values.wordpressAppPasswordHint = site.password.slice(-4);
    values.wordpressSiteName = account.siteName;
    wordpress = site.url;
  } else if (input.wordpressPostStatus === "publish" && current?.wordpressAppPassword) {
    // Publishing right away needs publish_posts; checked now, not when the first blog fails.
    await wordpressChecked(async () => wordpressAccount(await wordpressSite(current), "publish"));
  }
  if (input.instagramAutoPost && !input.instagramAccessToken && !current?.instagramAccessToken) throw new HttpError(409, "Hubungkan akun Instagram dulu.");
  if (input.facebookAutoPost && !input.facebookPageToken && !current?.facebookPageToken) throw new HttpError(409, "Hubungkan Page Facebook dulu.");
  if (input.wordpressAutoPost && !wordpress && !current?.wordpressAppPassword) throw new HttpError(409, "Hubungkan situs WordPress dulu.");
  if (input.instagramAutoPost !== undefined) values.instagramAutoPost = input.instagramAutoPost;
  if (input.facebookAutoPost !== undefined) values.facebookAutoPost = input.facebookAutoPost;
  if (input.wordpressAutoPost !== undefined) values.wordpressAutoPost = input.wordpressAutoPost;
  if (input.wordpressPostStatus) values.wordpressPostStatus = input.wordpressPostStatus;
  await db.insert(nayaVideoSettings).values({ workspaceId, ...values }).onConflictDoUpdate({ target: nayaVideoSettings.workspaceId, set: values });
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { voiceProvider: input.voiceProvider, voiceGender: input.voiceGender, keysSet, instagram, instagramAutoPost: input.instagramAutoPost, facebook, facebookAutoPost: input.facebookAutoPost, wordpress, wordpressPostStatus: input.wordpressPostStatus, wordpressAutoPost: input.wordpressAutoPost });
  return c.json(await settingsOf(workspaceId));
});

/** Disconnects Instagram: the token is forgotten and nothing is posted automatically any more. */
videosApi.delete("/settings/instagram", requireRole(), canMake, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  await db
    .update(nayaVideoSettings)
    .set({ instagramAccessToken: null, instagramAccessTokenHint: null, instagramUserId: null, instagramUsername: null, instagramTokenRefreshedAt: null, instagramAutoPost: false, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(nayaVideoSettings.workspaceId, workspaceId));
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { instagramDisconnected: true });
  return c.json(await settingsOf(workspaceId));
});

/** Disconnects the Facebook Page: the token is forgotten and nothing is posted automatically any more. */
videosApi.delete("/settings/facebook", requireRole(), canMake, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  await db
    .update(nayaVideoSettings)
    .set({ facebookPageToken: null, facebookPageTokenHint: null, facebookPageId: null, facebookPageName: null, facebookAutoPost: false, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(nayaVideoSettings.workspaceId, workspaceId));
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { facebookDisconnected: true });
  return c.json(await settingsOf(workspaceId));
});

/** Runs a WordPress check, turning its readable failure into a 400 for the settings form. */
const wordpressChecked = <T>(check: () => Promise<T>) =>
  check().catch((error: unknown) => {
    throw error instanceof WordPressError ? new HttpError(400, error.message) : error;
  });

/** Disconnects WordPress: the Application Password is forgotten and no blog is sent automatically any more. */
videosApi.delete("/settings/wordpress", requireRole(), canMake, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  await db
    .update(nayaVideoSettings)
    .set({ wordpressUrl: null, wordpressUsername: null, wordpressAppPassword: null, wordpressAppPasswordHint: null, wordpressSiteName: null, wordpressAutoPost: false, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(nayaVideoSettings.workspaceId, workspaceId));
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { wordpressDisconnected: true });
  return c.json(await settingsOf(workspaceId));
});

videosApi.delete("/settings/keys/:provider", requireRole(), canMake, async (c) => {
  const provider = c.req.param("provider");
  if (!isKeyed(provider)) throw new HttpError(404, "Penyedia suara tidak dikenal.");
  const workspaceId = getWorkspaceId(c);
  const actorId = getActorId(c);
  await db
    .update(nayaVideoSettings)
    .set({ [KEY_COLUMNS[provider].key]: null, [KEY_COLUMNS[provider].hint]: null, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(nayaVideoSettings.workspaceId, workspaceId));
  await audit(workspaceId, actorId, "naya.video.settings.update", "naya_video_settings", workspaceId, { keyRemoved: provider });
  return c.json(await settingsOf(workspaceId));
});

videosApi.get("/", requireRole(), canMake, async (c) => {
  const rows = await db
    .select({
      id: nayaVideos.id, kind: nayaVideos.kind, topic: nayaVideos.topic, durationSec: nayaVideos.durationSec, notes: nayaVideos.notes, voiceover: nayaVideos.voiceover, brandId: nayaVideos.brandId,
      status: nayaVideos.status, title: nayaVideos.title, caption: nayaVideos.caption, body: nayaVideos.body, hashtags: nayaVideos.hashtags, error: nayaVideos.error,
      fileBytes: nayaVideos.fileBytes, createdAt: nayaVideos.createdAt, startedAt: nayaVideos.startedAt,
      finishedAt: nayaVideos.finishedAt, createdBy: users.name,
      instagramStatus: nayaVideos.instagramStatus, instagramPermalink: nayaVideos.instagramPermalink,
      instagramError: nayaVideos.instagramError, instagramPostedAt: nayaVideos.instagramPostedAt,
      facebookStatus: nayaVideos.facebookStatus, facebookPermalink: nayaVideos.facebookPermalink,
      facebookError: nayaVideos.facebookError, facebookPostedAt: nayaVideos.facebookPostedAt,
      wordpressStatus: nayaVideos.wordpressStatus, wordpressPermalink: nayaVideos.wordpressPermalink,
      wordpressError: nayaVideos.wordpressError, wordpressPostedAt: nayaVideos.wordpressPostedAt,
    })
    .from(nayaVideos)
    .leftJoin(users, eq(users.id, nayaVideos.createdBy))
    .where(eq(nayaVideos.workspaceId, getWorkspaceId(c)))
    .orderBy(desc(nayaVideos.createdAt))
    .limit(50);
  return c.json({ videos: rows, fetchedAt: new Date().toISOString() });
});

/**
 * Queues a piece of content for video-worker, from the Konten page or from the AI assistant on
 * WhatsApp. Throws an HttpError a person can read: no voice key, an unknown brand, a full queue.
 */
export async function queueContent(workspaceId: string, input: ReturnType<typeof nayaVideoSchema.parse>, actorId: string | null): Promise<string> {
  const reel = input.kind === "reel";
  // Length and voice belong to a reel only.
  const durationSec = reel ? input.durationSec : 0;
  const voiceover = reel && input.voiceover;
  // Without the provider's key the voiceover would only fail after minutes of Claude; the form offers "Tanpa suara" instead.
  if (voiceover && !(await voiceOf(workspaceId))) throw new HttpError(409, "Isi API key penyedia suara yang dipilih dulu, pilih Edge TTS (gratis), atau buat video tanpa suara.");
  if (input.brandId && !(await findBrand(workspaceId, input.brandId))) throw new HttpError(400, "Brand tidak ditemukan.");
  const row = await db.transaction(async (tx) => {
    // Serializes count + insert per workspace, so concurrent requests cannot pass the cap together.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`naya-video:${workspaceId}`}))`);
    const [pending] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(nayaVideos)
      .where(and(eq(nayaVideos.workspaceId, workspaceId), inArray(nayaVideos.status, ["queued", "running"])));
    if ((pending?.count ?? 0) >= MAX_PENDING) throw new HttpError(409, `Sudah ada ${MAX_PENDING} konten dalam antrean. Tunggu sampai ada yang selesai.`);
    const [created] = await tx
      .insert(nayaVideos)
      .values({ workspaceId, kind: input.kind, topic: input.topic, durationSec, notes: input.notes || null, voiceover, brandId: input.brandId ?? null, createdBy: actorId })
      .returning({ id: nayaVideos.id });
    return created;
  });
  await audit(workspaceId, actorId, "naya.video.create", "naya_video", row!.id, { kind: input.kind, topic: input.topic, durationSec, voiceover, brandId: input.brandId });
  return row!.id;
}

videosApi.post("/", requireRole(), canMake, async (c) => {
  const input = parseWith(nayaVideoSchema, await c.req.json());
  return c.json({ id: await queueContent(getWorkspaceId(c), input, getActorId(c)) }, 201);
});

videosApi.get("/:id/file", requireRole(), canMake, async (c) => {
  const id = videoId(c);
  const row = await findVideo(getWorkspaceId(c), id);
  const file = Bun.file(filePath(id, row.kind));
  if (row.status !== "done" || !(await file.exists())) throw new HttpError(404, "File konten belum ada.");
  const { type, name, ext } = fileOf(row.kind);
  return new Response(file, {
    headers: { "content-type": type, "content-length": String(file.size), "content-disposition": `inline; filename="${name}-${id.slice(0, 8)}.${ext}"`, "cache-control": "private, max-age=3600" },
  });
});

videosApi.delete("/:id", requireRole(), canMake, async (c) => {
  const id = videoId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findVideo(workspaceId, id);
  if (row.status === "running") throw new HttpError(409, "Konten sedang dibuat; hapus setelah selesai.");
  // Meta may still be fetching or receiving the file.
  if (row.instagramStatus === "publishing" || row.facebookStatus === "publishing" || row.wordpressStatus === "publishing") throw new HttpError(409, "Konten sedang diposting; hapus setelah selesai.");
  await db.delete(nayaVideos).where(eq(nayaVideos.id, id));
  await rm(filePath(id, row.kind), { force: true });
  await audit(workspaceId, getActorId(c), "naya.video.delete", "naya_video", id);
  return c.json({ ok: true });
});

/**
 * Posts a finished reel or post to Instagram or the Facebook Page, or sends a blog to WordPress, now or
 * again after a failure. Runs in the background; the list shows how it went.
 */
for (const platform of NAYA_PUBLISH_TARGETS) {
  videosApi.post(`/:id/${platform}`, requireRole(), canMake, async (c) => {
    const id = videoId(c);
    const workspaceId = getWorkspaceId(c);
    const row = await findVideo(workspaceId, id);
    const { name, columns, kinds, wrongKind } = PLATFORMS[platform];
    if (!(kinds as readonly string[]).includes(row.kind)) throw new HttpError(409, wrongKind);
    if (row.status !== "done") throw new HttpError(409, "Konten belum selesai dibuat.");
    if (row[columns.status] === "published") throw new HttpError(409, `Konten ini sudah diposting ke ${name}.`);
    if (!(await startPost(platform, workspaceId, id, getActorId(c)))) throw new HttpError(409, `Konten ini sedang diposting ke ${name}.`);
    return c.json({ ok: true }, 202);
  });
}

/**
 * The MP4 or JPEG for Meta to fetch while posting: no sign-in, only a signed link that expires
 * (`signedVideoUrl`). The id in the path and the signature must match.
 */
videosApi.get("/:id/public", async (c) => {
  const id = videoId(c);
  if (!(await validVideoSignature(id, c.req.query("exp"), c.req.query("sig")))) throw new HttpError(404, "Video tidak ditemukan.");
  const [row] = await db.select({ kind: nayaVideos.kind }).from(nayaVideos).where(eq(nayaVideos.id, id)).limit(1);
  const file = row && Bun.file(filePath(id, row.kind));
  if (!file || !(await file.exists())) throw new HttpError(404, "Video tidak ditemukan.");
  return new Response(file, { headers: { "content-type": fileOf(row.kind).type, "content-length": String(file.size), "cache-control": "private, no-store" } });
});

/* ---------- Posting to Instagram, Facebook and WordPress ---------- */

type Settings = NonNullable<Awaited<ReturnType<typeof settingsRow>>>;
type Posted = { mediaId: string; permalink: string | null };
/** What a platform posts from: the finished content's fields. */
type Source = { id: string; kind: string; topic: string; title: string | null; caption: string | null; hashtags: string | null; body: string | null };

const SOCIAL = { kinds: ["post", "reel"], wrongKind: "Artikel blog tidak diposting ke media sosial; kirim ke WordPress, atau salin atau unduh artikelnya." } as const;

/**
 * Each platform: its name, its columns on naya_videos, which kinds it takes (and which of them it gets
 * automatically when switched on), whether it is connected, and how it posts.
 */
const PLATFORMS = {
  instagram: {
    ...SOCIAL,
    // Posting otomatis is for reels; a post is posted when someone presses its button.
    autoKinds: ["reel"],
    name: "Instagram",
    columns: { status: "instagramStatus", error: "instagramError", startedAt: "instagramStartedAt", mediaId: "instagramMediaId", permalink: "instagramPermalink", postedAt: "instagramPostedAt" },
    autoPost: (settings: Settings) => settings.instagramAutoPost,
    ready: (settings: Settings | undefined) => {
      // Meta fetches the MP4 from the API's public address.
      if (!apiPublicUrl()) throw new HttpError(409, "API_PUBLIC_URL belum diatur di server, jadi Instagram tidak bisa mengambil videonya.");
      if (!settings?.instagramAccessToken || !settings.instagramUserId) throw new HttpError(409, "Hubungkan akun Instagram dulu.");
    },
    post: postToInstagram,
  },
  facebook: {
    ...SOCIAL,
    autoKinds: ["reel"],
    name: "Facebook",
    columns: { status: "facebookStatus", error: "facebookError", startedAt: "facebookStartedAt", mediaId: "facebookMediaId", permalink: "facebookPermalink", postedAt: "facebookPostedAt" },
    autoPost: (settings: Settings) => settings.facebookAutoPost,
    ready: (settings: Settings | undefined) => {
      if (!settings?.facebookPageToken || !settings.facebookPageId) throw new HttpError(409, "Hubungkan Page Facebook dulu.");
    },
    post: postToFacebook,
  },
  wordpress: {
    kinds: ["blog"],
    autoKinds: ["blog"],
    wrongKind: "Hanya artikel blog yang dikirim ke WordPress.",
    name: "WordPress",
    columns: { status: "wordpressStatus", error: "wordpressError", startedAt: "wordpressStartedAt", mediaId: "wordpressPostId", permalink: "wordpressPermalink", postedAt: "wordpressPostedAt" },
    autoPost: (settings: Settings) => settings.wordpressAutoPost,
    ready: (settings: Settings | undefined) => {
      if (!settings?.wordpressAppPassword || !settings.wordpressUrl || !settings.wordpressUsername) throw new HttpError(409, "Hubungkan situs WordPress dulu.");
    },
    post: postToWordPress,
  },
} as const satisfies Record<NayaPublishTarget, {
  name: string;
  kinds: readonly NayaContentKind[];
  autoKinds: readonly NayaContentKind[];
  wrongKind: string;
  columns: Record<"status" | "error" | "startedAt" | "mediaId" | "permalink" | "postedAt", keyof typeof nayaVideos.$inferSelect>;
  autoPost: (settings: Settings) => boolean;
  ready: (settings: Settings | undefined) => void;
  post: (workspaceId: string, source: Source) => Promise<Posted>;
}>;

/** What goes with a post on the platform: a reel's caption (hashtags included), or a post's caption and hashtags. */
const captionOf = (row: { caption: string | null; hashtags: string | null; title: string | null }) =>
  [row.caption ?? row.title ?? "", row.hashtags ?? ""].filter(Boolean).join("\n\n");

/**
 * Marks finished content as being posted to a platform and posts it in the background. false when it
 * is already being posted or was posted (the update is conditional, so two clicks cannot post it twice).
 */
async function startPost(platform: NayaPublishTarget, workspaceId: string, id: string, actorId: string | null): Promise<boolean> {
  const { columns, ready, post } = PLATFORMS[platform];
  ready(await settingsRow(workspaceId));
  const status = nayaVideos[columns.status];
  const [claimed] = await db
    .update(nayaVideos)
    .set({ [columns.status]: "publishing", [columns.error]: null, [columns.startedAt]: new Date() })
    .where(and(eq(nayaVideos.id, id), eq(nayaVideos.status, "done"), or(isNull(status), eq(status, "failed"))))
    .returning({ id: nayaVideos.id, kind: nayaVideos.kind, topic: nayaVideos.topic, title: nayaVideos.title, caption: nayaVideos.caption, hashtags: nayaVideos.hashtags, body: nayaVideos.body });
  if (!claimed) return false;
  await audit(workspaceId, actorId, `naya.video.${platform}.start`, "naya_video", id);
  void (async () => {
    try {
      const posted = await post(workspaceId, claimed);
      await db
        .update(nayaVideos)
        .set({ [columns.status]: "published", [columns.mediaId]: posted.mediaId, [columns.permalink]: posted.permalink, [columns.error]: null, [columns.postedAt]: new Date() })
        .where(eq(nayaVideos.id, id));
      await audit(workspaceId, null, `naya.video.${platform}.published`, "naya_video", id, { mediaId: posted.mediaId });
    } catch (error) {
      const known = error instanceof InstagramError || error instanceof FacebookError || error instanceof WordPressError;
      const message = known ? error.message : `Posting ke ${PLATFORMS[platform].name} gagal karena kesalahan server.`;
      if (!known) console.error(`naya videos: posting ${id} to ${platform} failed`, error);
      await db.update(nayaVideos).set({ [columns.status]: "failed", [columns.error]: message }).where(eq(nayaVideos.id, id));
      await audit(workspaceId, null, `naya.video.${platform}.failed`, "naya_video", id, { error: message });
    }
  })();
  return true;
}

async function postToInstagram(workspaceId: string, { id, kind, ...content }: Source): Promise<Posted> {
  const settings = await settingsRow(workspaceId);
  const base = apiPublicUrl();
  if (!settings?.instagramAccessToken || !settings.instagramUserId || !base) throw new InstagramError("Akun Instagram sudah diputus.");
  let token: string;
  try {
    token = await decryptSecret(settings.instagramAccessToken);
  } catch {
    throw new InstagramError("Access token Instagram tidak bisa dibaca lagi (ENCRYPTION_KEY berubah?). Hubungkan ulang akunnya.");
  }
  if (!settings.instagramTokenRefreshedAt || Date.now() - settings.instagramTokenRefreshedAt.getTime() > TOKEN_REFRESH_MS) {
    // A token left alone for 60 days dies; posting keeps it alive. A failed refresh still leaves the old one to try.
    try {
      token = await refreshInstagramToken(token);
      await db
        .update(nayaVideoSettings)
        .set({ instagramAccessToken: await encryptSecret(token), instagramAccessTokenHint: token.slice(-4), instagramTokenRefreshedAt: new Date() })
        .where(eq(nayaVideoSettings.workspaceId, workspaceId));
    } catch (error) {
      console.warn(`naya videos: Instagram token of workspace ${workspaceId} not refreshed: ${(error as Error).message}`);
    }
  }
  const url = await signedVideoUrl(base, id);
  const caption = captionOf(content);
  return kind === "post" ? publishImage({ userId: settings.instagramUserId, token, imageUrl: url, caption }) : publishReel({ userId: settings.instagramUserId, token, videoUrl: url, caption });
}

async function postToFacebook(workspaceId: string, { id, kind, ...content }: Source): Promise<Posted> {
  const settings = await settingsRow(workspaceId);
  if (!settings?.facebookPageToken || !settings.facebookPageId) throw new FacebookError("Page Facebook sudah diputus.");
  let token: string;
  try {
    token = await decryptSecret(settings.facebookPageToken);
  } catch {
    throw new FacebookError("Access token Facebook tidak bisa dibaca lagi (ENCRYPTION_KEY berubah?). Hubungkan ulang Page-nya.");
  }
  const file = Bun.file(filePath(id, kind));
  if (!(await file.exists())) throw new FacebookError("File konten tidak ada lagi.");
  const caption = captionOf(content);
  return kind === "post" ? publishPagePhoto({ pageId: settings.facebookPageId, token, file, caption }) : publishPageReel({ pageId: settings.facebookPageId, token, file, caption });
}

/** The connected WordPress site with its Application Password, decrypted. */
async function wordpressSite(settings: Settings) {
  if (!settings.wordpressAppPassword || !settings.wordpressUrl || !settings.wordpressUsername) throw new WordPressError("Situs WordPress sudah diputus.");
  try {
    return { url: settings.wordpressUrl, username: settings.wordpressUsername, password: await decryptSecret(settings.wordpressAppPassword) };
  } catch {
    throw new WordPressError("Application Password WordPress tidak bisa dibaca lagi (ENCRYPTION_KEY berubah?). Hubungkan ulang situsnya.");
  }
}

/** A blog becomes a WordPress post: its cover the featured image, its summary the excerpt. */
async function postToWordPress(workspaceId: string, { id, kind, topic, title, caption, body }: Source): Promise<Posted> {
  const settings = await settingsRow(workspaceId);
  if (!settings) throw new WordPressError("Situs WordPress sudah diputus.");
  const site = await wordpressSite(settings);
  if (!body) throw new WordPressError("Artikel blog kosong.");
  const cover = Bun.file(filePath(id, kind));
  if (!(await cover.exists())) throw new WordPressError("Gambar sampul tidak ada lagi.");
  return publishArticle(site, { title: title ?? topic, body, excerpt: caption, cover, status: settings.wordpressPostStatus as NayaWordPressPostStatus });
}

/* ---------- video-worker (x-internal-token + x-workspace-id) ---------- */

/**
 * The oldest queued job, now running; null when there is none. Also fails runs left by a dead worker.
 * Carries the workspace's voice (provider, voice and its key) for a voiceover; the worker passes it to Claude's tools.
 */
videosApi.post("/claim", ...worker, async (c) => {
  const workspaceId = getWorkspaceId(c);
  await db
    .update(nayaVideos)
    .set({ status: "failed", error: "Worker berhenti sebelum konten selesai.", finishedAt: new Date() })
    .where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos.status, "running"), lt(nayaVideos.startedAt, new Date(Date.now() - STALE_RUN_MS))));
  for (const { name, columns } of Object.values(PLATFORMS)) {
    await db
      .update(nayaVideos)
      .set({ [columns.status]: "failed", [columns.error]: `Posting terputus (server dimulai ulang). Cek ${name} dulu sebelum mencoba lagi.` })
      .where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos[columns.status], "publishing"), lt(nayaVideos[columns.startedAt], new Date(Date.now() - STALE_POST_MS))));
  }
  const job = await db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: nayaVideos.id })
      .from(nayaVideos)
      .where(and(eq(nayaVideos.workspaceId, workspaceId), eq(nayaVideos.status, "queued")))
      .orderBy(asc(nayaVideos.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [claimed] = await tx
      .update(nayaVideos)
      .set({ status: "running", startedAt: new Date() })
      .where(eq(nayaVideos.id, next.id))
      .returning({ id: nayaVideos.id, kind: nayaVideos.kind, topic: nayaVideos.topic, durationSec: nayaVideos.durationSec, notes: nayaVideos.notes, voiceover: nayaVideos.voiceover, brandId: nayaVideos.brandId });
    return claimed ?? null;
  });
  if (!job) return c.json({ job: null });
  // The Brand Bible, when the content names a brand: the worker puts it in Claude's prompt.
  const brand = job.brandId ? await findBrand(workspaceId, job.brandId) : null;
  return c.json({ job: { ...job, voice: job.voiceover ? await voiceOf(workspaceId) : null, brand: brand && { name: brand.name, prompt: nayaBrandPrompt(brand) } } });
});

/** The finished file as the raw request body: the MP4 of a reel, the JPEG of a blog or a post. */
videosApi.put("/:id/file", ...worker, async (c) => {
  const id = videoId(c);
  const row = await findVideo(getWorkspaceId(c), id);
  if (row.status !== "running") throw new HttpError(409, "Konten ini tidak sedang dibuat.");
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) throw new HttpError(400, "File kosong atau lebih dari 100 MB.");
  if (!rightFile(row.kind, new Uint8Array(body))) throw new HttpError(400, `File ini bukan ${fileOf(row.kind).ext === "jpg" ? "JPEG" : "MP4"}.`);
  await mkdir(VIDEO_DIR, { recursive: true });
  // Written next to the target and renamed, so a half-written file is never served.
  const target = filePath(id, row.kind);
  const partial = `${target}.part`;
  await Bun.write(partial, body);
  await rename(partial, target);
  await db.update(nayaVideos).set({ fileBytes: body.byteLength }).where(eq(nayaVideos.id, id));
  return c.json({ ok: true, bytes: body.byteLength });
});

videosApi.post("/:id/finish", ...worker, async (c) => {
  const id = videoId(c);
  const workspaceId = getWorkspaceId(c);
  const row = await findVideo(workspaceId, id);
  if (row.status !== "running") throw new HttpError(409, "Konten ini tidak sedang dibuat.");
  const result = parseWith(nayaVideoFinishSchema, await c.req.json());
  if (result.status === "done" && !row.fileBytes) throw new HttpError(409, "Unggah filenya dulu.");
  if (result.status === "done" && row.kind === "blog" && !result.body) throw new HttpError(400, "Artikel blog kosong.");
  await db
    .update(nayaVideos)
    .set(result.status === "done"
      ? { status: "done", title: result.title || null, caption: result.caption || null, body: row.kind === "blog" ? result.body || null : null, hashtags: row.kind === "post" ? result.hashtags || null : null, error: null, finishedAt: new Date() }
      : { status: "failed", error: result.error, finishedAt: new Date() })
    .where(eq(nayaVideos.id, id));
  await audit(workspaceId, null, `naya.video.${result.status}`, "naya_video", id);
  /** Per platform: "started", "skipped" (not on, or already posted), or why it could not start. */
  const posting: Partial<Record<NayaPublishTarget, string>> = {};
  const settings = result.status === "done" ? await settingsRow(workspaceId) : undefined;
  for (const platform of NAYA_PUBLISH_TARGETS) {
    const { autoKinds, autoPost } = PLATFORMS[platform];
    if (!settings || !(autoKinds as readonly string[]).includes(row.kind) || !autoPost(settings)) continue;
    // The content is done either way; a posting problem shows on it, not as a failed finish.
    posting[platform] = await startPost(platform, workspaceId, id, null).then((started) => (started ? "started" : "skipped"), (error: Error) => error.message);
    if (posting[platform] !== "started" && posting[platform] !== "skipped") {
      const { columns } = PLATFORMS[platform];
      await db.update(nayaVideos).set({ [columns.status]: "failed", [columns.error]: posting[platform] }).where(eq(nayaVideos.id, id));
    }
  }
  return c.json({ ok: true, posting });
});
