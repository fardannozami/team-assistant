/**
 * Naya: single sign-on helpers and the MCP endpoint Hermes agents call.
 */
import { describe, expect, test } from "bun:test";
import { nayaBrandCompleteness, nayaBrandIdIn, nayaBrandMarker, nayaBrandPrompt, nayaBrandSchema, nayaInstructionSchema } from "@repo/shared";
import { createApiTokenSchema, nayaJobCategory, nayaJobFinishSchema, nayaJobSchema, nayaJobUpdateSchema, nayaSees, nayaVideoFinishSchema, nayaVideoSchema, nayaVideoSettingsSchema } from "@repo/shared";
import { apiPublicUrl, InstagramError, publishImage, publishReel, signedVideoUrl, validVideoSignature } from "./modules/naya/instagram.js";
import { FacebookError, facebookPage, publishPagePhoto, publishPageReel } from "./modules/naya/facebook.js";
import { articleHtml, publishArticle, wordpressAccount, wordpressBaseUrl, WordPressError } from "./modules/naya/wordpress.js";
import { newSecret, safeEqual, sha256Hex } from "./modules/auth/login-links.js";
import { handleRpc, type McpTool } from "./modules/mcp/protocol.js";
import { READ_TOOLS } from "./modules/mcp/tools.js";
import { OPS_TOOLS } from "./modules/mcp/ops-tools.js";
import { demuxLogs, opsServices, opsStatus, redactSecrets } from "./modules/ops/service.js";
import { nayaPermissions, type NayaAgent } from "./modules/naya/agents.js";
import { chatEndpoint, relayStream } from "./modules/naya/chat.js";
import { isOperatorWorkspace } from "./lib/operator.js";
import { isJobKeyword, isNayaKeyword } from "./modules/naya/login.js";
import { offNightShift, splitTasks, teamPresence, teamTasks, withOwnTasks } from "./modules/naya/team.js";

describe("sign-in link secrets", () => {
  test("codes are prefixed, url-safe and unique; only their hash is kept", () => {
    const a = newSecret("ta_login");
    const b = newSecret("ta_login");
    expect(a).toMatch(/^ta_login_[A-Za-z0-9_-]{32}$/);
    expect(a).not.toBe(b);
    expect(sha256Hex(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256Hex(a)).not.toBe(sha256Hex(b));
  });

  test("secret comparison is exact", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("whatsapp sign-in link", () => {
  test("only the bare keyword asks for a link", () => {
    expect(isNayaKeyword("NAYA")).toBe(true);
    expect(isNayaKeyword("  naya ")).toBe(true);
    expect(isNayaKeyword("naya tolong carikan leads")).toBe(false);
    expect(isNayaKeyword("")).toBe(false);
  });

  test("JOB asks for a link into Job Analyzer", () => {
    expect(["JOB", " jobs ", "Job Analyzer", "job analyser"].map(isJobKeyword)).toEqual([true, true, true, true]);
    expect(["job ini bagus", "NAYA", ""].map(isJobKeyword)).toEqual([false, false, false]);
  });
});

describe("job analyzer", () => {
  test("Owner, Admin and PM use it", () => {
    expect(["Owner", "Admin", "PM", "Employee", null].map((role) => nayaSees(role, "jobs"))).toEqual([true, true, true, false, false]);
  });

  test("a job needs something to read", () => {
    expect(nayaJobSchema.safeParse({}).success).toBe(false);
    expect(nayaJobSchema.safeParse({ fields: { title: "  " } }).success).toBe(false);
    expect(nayaJobSchema.parse({ jobUrl: "https://www.upwork.com/jobs/~01" })).toMatchObject({ platform: "Upwork", goal: 2, images: [] });
    expect(nayaJobSchema.safeParse({ jobUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(nayaJobSchema.safeParse({ fields: { desc: "Need a SaaS dashboard" }, goal: 4 }).success).toBe(false);
  });

  test("screenshots are images, one per section", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(nayaJobSchema.safeParse({ images: [{ section: "client", dataUrl: png }] }).success).toBe(true);
    expect(nayaJobSchema.safeParse({ images: [{ section: "client", dataUrl: png }, { section: "client", dataUrl: png }] }).success).toBe(false);
    expect(nayaJobSchema.safeParse({ images: [{ section: "client", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" }] }).success).toBe(false);
    expect(nayaJobSchema.safeParse({ images: [{ section: "other", dataUrl: png }] }).success).toBe(false);
  });

  test("the worker reports a decision and a score", () => {
    const done = { status: "done", score: 72, criteria: [{ name: "Skill compatibility", score: 20, max: 25, reason: "Cocok." }], decision: "APPLY", analysis: "## Job Overview" };
    expect(nayaJobFinishSchema.safeParse(done).success).toBe(true);
    expect(nayaJobFinishSchema.safeParse({ ...done, decision: "MAYBE" }).success).toBe(false);
    expect(nayaJobFinishSchema.safeParse({ ...done, score: 120 }).success).toBe(false);
    expect(nayaJobFinishSchema.safeParse({ status: "failed", error: "Claude timed out" }).success).toBe(true);
  });

  test("score bands and tracked updates", () => {
    expect([95, 80, 79, 65, 64, 50, 49, 0].map(nayaJobCategory)).toEqual(["Prioritas", "Prioritas", "Layak", "Layak", "Investigasi", "Investigasi", "Lewati", "Lewati"]);
    expect(nayaJobUpdateSchema.safeParse({}).success).toBe(false);
    expect(nayaJobUpdateSchema.safeParse({ proposalStatus: "Interview" }).success).toBe(true);
    expect(nayaJobUpdateSchema.safeParse({ proposalStatus: "Won" }).success).toBe(false);
    expect(nayaJobUpdateSchema.safeParse({ sentDate: "07/12/2026" }).success).toBe(false);
  });
});

describe("video reels", () => {
  test("only Owner and Admin make reels", () => {
    expect(["Owner", "Admin", "PM", "Employee", null].map((role) => nayaSees(role, "videos"))).toEqual([true, true, false, false, false]);
  });

  test("a topic is required; length is 15, 30 or 60 seconds (30 by default); voiceover unless turned off", () => {
    expect(nayaVideoSchema.parse({ topic: "  Tips hemat listrik  " })).toEqual({ kind: "reel", topic: "Tips hemat listrik", durationSec: 30, voiceover: true });
    expect(nayaVideoSchema.parse({ topic: "Tips hemat listrik", voiceover: false }).voiceover).toBe(false);
    expect(nayaVideoSchema.safeParse({ topic: "ab" }).success).toBe(false);
    expect(nayaVideoSchema.safeParse({ topic: "Tips hemat listrik", durationSec: 45 }).success).toBe(false);
    expect(nayaVideoSchema.parse({ topic: "Tips", durationSec: 60, notes: "untuk ibu rumah tangga" }).durationSec).toBe(60);
    // Konten: a blog article or a social post comes from the same queue.
    expect(nayaVideoSchema.parse({ kind: "blog", topic: "Cara memilih CRM" }).kind).toBe("blog");
    expect(nayaVideoSchema.parse({ kind: "post", topic: "Promo akhir tahun" }).kind).toBe("post");
    expect(nayaVideoSchema.safeParse({ kind: "podcast", topic: "Promo akhir tahun" }).success).toBe(false);
  });

  test("a HeyGen key is one trimmed token of a sensible length", () => {
    expect(nayaVideoSettingsSchema.parse({ heygenApiKey: "  sk_V2_abcdef123456  " })).toEqual({ heygenApiKey: "sk_V2_abcdef123456" });
    expect(nayaVideoSettingsSchema.safeParse({ heygenApiKey: "short" }).success).toBe(false);
    expect(nayaVideoSettingsSchema.safeParse({ heygenApiKey: "two words here" }).success).toBe(false);
  });

  test("voice settings are saved a part at a time, from the known providers only", () => {
    expect(nayaVideoSettingsSchema.parse({ voiceProvider: "edge", voiceGender: "male" })).toEqual({ voiceProvider: "edge", voiceGender: "male" });
    expect(nayaVideoSettingsSchema.parse({ voiceProvider: "gemini" })).toEqual({ voiceProvider: "gemini" });
    expect(nayaVideoSettingsSchema.parse({ elevenlabsApiKey: " sk_abcdef1234567890 " })).toEqual({ elevenlabsApiKey: "sk_abcdef1234567890" });
    expect(nayaVideoSettingsSchema.safeParse({ voiceProvider: "openai" }).success).toBe(false);
    expect(nayaVideoSettingsSchema.safeParse({ voiceGender: "robot" }).success).toBe(false);
    expect(nayaVideoSettingsSchema.safeParse({}).success).toBe(false);
  });

  test("an Instagram token is one trimmed token; auto-post is a switch", () => {
    expect(nayaVideoSettingsSchema.parse({ instagramAccessToken: "  IGAAabcdefghijklmnopqrstuvwxyz  " })).toEqual({ instagramAccessToken: "IGAAabcdefghijklmnopqrstuvwxyz" });
    expect(nayaVideoSettingsSchema.parse({ instagramAutoPost: false })).toEqual({ instagramAutoPost: false });
    expect(nayaVideoSettingsSchema.safeParse({ instagramAccessToken: "IGAAshort" }).success).toBe(false);
    expect(nayaVideoSettingsSchema.safeParse({ instagramAccessToken: "IGAA abcdefghijklmnopqrstuvwxyz" }).success).toBe(false);
  });

  test("Meta gets the MP4 only through a signed link for that video, until it expires", async () => {
    const id = "6f1c2c3e-1111-4222-8333-944455566677";
    const now = 1_800_000_000_000;
    const url = new URL(await signedVideoUrl("https://api.example.com", id, now));
    expect(url.pathname).toBe(`/naya/videos/${id}/public`);
    const exp = url.searchParams.get("exp") ?? undefined;
    const sig = url.searchParams.get("sig") ?? undefined;
    expect(await validVideoSignature(id, exp, sig, now)).toBe(true);
    expect(await validVideoSignature(id, exp, sig, now + 3 * 60 * 60_000)).toBe(false);
    expect(await validVideoSignature("6f1c2c3e-1111-4222-8333-000000000000", exp, sig, now)).toBe(false);
    expect(await validVideoSignature(id, String(Number(exp) + 1), sig, now)).toBe(false);
    expect(await validVideoSignature(id, exp, undefined, now)).toBe(false);
  });

  test("a reel is posted as a container, published once Meta has processed it, with the token never in a POST's URL", async () => {
    const calls: { method: string; url: string; body: string }[] = [];
    const statuses = ["IN_PROGRESS", "FINISHED"];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ method: init?.method ?? "GET", url, body: init?.body ? String(init.body) : "" });
      const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
      if (url.includes("/17841/media_publish")) return json({ id: "media-9" });
      if (url.includes("/17841/media")) return json({ id: "container-1" });
      if (url.includes("/container-1")) return json({ status_code: statuses.shift() });
      if (url.includes("/media-9")) return json({ permalink: "https://www.instagram.com/reel/abc/" });
      return json({ error: { message: "unexpected" } });
    }) as typeof fetch;
    try {
      const posted = await publishReel({ userId: "17841", token: "IGAAsecret", videoUrl: "https://api.example.com/v.mp4", caption: "Halo #umkm" }, async () => {});
      expect(posted).toEqual({ mediaId: "media-9", permalink: "https://www.instagram.com/reel/abc/" });
      expect(calls.map((call) => call.method)).toEqual(["POST", "GET", "GET", "POST", "GET"]);
      const create = new URLSearchParams(calls[0]!.body);
      expect([create.get("media_type"), create.get("video_url"), create.get("caption")]).toEqual(["REELS", "https://api.example.com/v.mp4", "Halo #umkm"]);
      expect(new URLSearchParams(calls[3]!.body).get("creation_id")).toBe("container-1");
      expect(calls.filter((call) => call.method === "POST").every((call) => !call.url.includes("IGAAsecret"))).toBe(true);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("an image post goes to Instagram as an image_url container with its caption, not as a reel", async () => {
    const calls: { url: string; body: string }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? String(init.body) : "" });
      const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
      if (url.includes("/1/media_publish")) return json({ id: "m-2" });
      if (url.includes("/1/media")) return json({ id: "c-2" });
      if (url.includes("/c-2")) return json({ status_code: "FINISHED" });
      return json({ permalink: "https://www.instagram.com/p/xyz/" });
    }) as typeof fetch;
    try {
      expect(await publishImage({ userId: "1", token: "t", imageUrl: "https://api.example.com/p.jpg", caption: "Promo\n\n#umkm" }, async () => {})).toEqual({ mediaId: "m-2", permalink: "https://www.instagram.com/p/xyz/" });
      const create = new URLSearchParams(calls[0]!.body);
      expect([create.get("image_url"), create.get("caption"), create.get("media_type")]).toEqual(["https://api.example.com/p.jpg", "Promo\n\n#umkm", null]);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("an image post goes to the Facebook Page as an uploaded photo with its caption", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: init?.body });
      return new Response(JSON.stringify({ id: "photo-1", post_id: "555_9" }), { headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      const file = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
      expect(await publishPagePhoto({ pageId: "555", token: "EAApage", file, caption: "Promo #umkm" })).toEqual({ mediaId: "555_9", permalink: "https://www.facebook.com/555_9" });
      expect(calls[0]!.url).toBe("https://graph.facebook.com/v24.0/555/photos");
      const form = calls[0]!.body as FormData;
      expect([form.get("message"), form.get("published"), form.get("source") instanceof Blob]).toEqual(["Promo #umkm", "true", true]);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("Instagram's processing error and an expired token become readable messages", async () => {
    const original = globalThis.fetch;
    const answer = (data: unknown, status = 200) => async () => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    try {
      globalThis.fetch = (async (input: string | URL) => String(input).includes("/media") ? answer({ id: "c" })() : answer({ status_code: "ERROR", status: "Video too short" })()) as typeof fetch;
      await expect(publishReel({ userId: "1", token: "t", videoUrl: "https://x/v.mp4", caption: "" }, async () => {})).rejects.toThrow("Video too short");
      globalThis.fetch = answer({ error: { code: 190, message: "Session expired" } }, 400) as unknown as typeof fetch;
      await expect(publishReel({ userId: "1", token: "t", videoUrl: "https://x/v.mp4", caption: "" }, async () => {})).rejects.toBeInstanceOf(InstagramError);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("a Page reel is uploaded from here, published with its caption, and done once Facebook has published it", async () => {
    const calls: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
    const phases = [{ status: "in_progress" }, { status: "complete" }];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ method: init?.method ?? "GET", url, headers: Object.fromEntries(new Headers(init?.headers).entries()), body: init?.body });
      const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
      if (url.includes("rupload.facebook.com")) return json({ success: true });
      if (url.includes("/555/video_reels")) return json(calls.length === 1 ? { video_id: "v-7", upload_url: "https://rupload.facebook.com/video-upload/v-7" } : { success: true });
      if (url.includes("/v-7?") && url.includes("fields=status")) return json({ status: { video_status: "processing", processing_phase: { status: "complete" }, publishing_phase: phases.shift() } });
      if (url.includes("/v-7?")) return json({ permalink_url: "/reel/987" });
      return json({ error: { message: "unexpected" } });
    }) as typeof fetch;
    try {
      const file = new Blob([new Uint8Array(1234)], { type: "video/mp4" });
      const posted = await publishPageReel({ pageId: "555", token: "EAApage", file, caption: "Halo #umkm" }, async () => {});
      expect(posted).toEqual({ mediaId: "v-7", permalink: "https://www.facebook.com/reel/987" });
      expect(new URLSearchParams(String(calls[0]!.body)).get("upload_phase")).toBe("start");
      expect(calls[1]!.url).toBe("https://rupload.facebook.com/video-upload/v24.0/v-7");
      expect([calls[1]!.headers.authorization, calls[1]!.headers.offset, calls[1]!.headers.file_size]).toEqual(["OAuth EAApage", "0", "1234"]);
      const finish = new URLSearchParams(String(calls[2]!.body));
      expect([finish.get("upload_phase"), finish.get("video_id"), finish.get("video_state"), finish.get("description")]).toEqual(["finish", "v-7", "PUBLISHED", "Halo #umkm"]);
      expect(calls.filter((call) => call.method === "GET" && call.url.includes("fields=status"))).toHaveLength(2);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("a personal token is refused, and Facebook's processing error is shown", async () => {
    const original = globalThis.fetch;
    const answer = (data: unknown, status = 200) => async () => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    try {
      globalThis.fetch = answer({ error: { code: 100, message: "(#100) Tried accessing nonexisting field (category) on node type (User)" } }, 400) as unknown as typeof fetch;
      await expect(facebookPage("EAAuser")).rejects.toThrow("token akun pribadi");
      globalThis.fetch = answer({ id: "555", name: "Digdaya", category: "Software" }) as unknown as typeof fetch;
      expect(await facebookPage("EAApage")).toEqual({ pageId: "555", name: "Digdaya" });
      globalThis.fetch = (async (input: string | URL) => {
        const url = String(input);
        if (url.includes("rupload")) return answer({ success: true })();
        if (url.includes("fields=status")) return answer({ status: { video_status: "processing", processing_phase: { status: "error", error: { message: "Resolution too low" } } } })();
        return answer({ video_id: "v", success: true })();
      }) as typeof fetch;
      await expect(publishPageReel({ pageId: "1", token: "t", file: new Blob(["x"]), caption: "" }, async () => {})).rejects.toThrow(new FacebookError("Facebook gagal memproses video: Resolution too low"));
    } finally {
      globalThis.fetch = original;
    }
  });

  test("a Facebook Page token is one trimmed token; auto-post is a switch", () => {
    expect(nayaVideoSettingsSchema.parse({ facebookPageToken: " EAAabcdefghijklmnopqrstuvwxyz " })).toEqual({ facebookPageToken: "EAAabcdefghijklmnopqrstuvwxyz" });
    expect(nayaVideoSettingsSchema.parse({ facebookAutoPost: true })).toEqual({ facebookAutoPost: true });
    expect(nayaVideoSettingsSchema.safeParse({ facebookPageToken: "EAA abcdefghijklmnopqrstuvwxyz" }).success).toBe(false);
  });

  test("a WordPress address is https, without wp-admin, wp-json or a trailing slash", () => {
    expect(wordpressBaseUrl(" https://blog.digdaya.co/wp-admin/ ")).toBe("https://blog.digdaya.co");
    expect(wordpressBaseUrl("https://digdaya.co/blog/wp-json/wp/v2?x=1")).toBe("https://digdaya.co/blog");
    expect(() => wordpressBaseUrl("http://blog.digdaya.co")).toThrow("harus HTTPS");
    expect(() => wordpressBaseUrl("https://admin:pw@blog.digdaya.co")).toThrow(WordPressError);
    expect(() => wordpressBaseUrl("bukan alamat")).toThrow(WordPressError);
  });

  test("WordPress is connected with all three fields at once; the post status is draft or publish", () => {
    const connect = { wordpressUrl: "https://blog.digdaya.co", wordpressUsername: "naya", wordpressAppPassword: "abcd efgh ijkl mnop qrst uvwx" };
    expect(nayaVideoSettingsSchema.parse(connect)).toEqual(connect);
    expect(nayaVideoSettingsSchema.safeParse({ wordpressUrl: connect.wordpressUrl, wordpressUsername: "naya" }).success).toBe(false);
    expect(nayaVideoSettingsSchema.parse({ wordpressPostStatus: "publish", wordpressAutoPost: true })).toEqual({ wordpressPostStatus: "publish", wordpressAutoPost: true });
    expect(nayaVideoSettingsSchema.safeParse({ wordpressPostStatus: "pending" }).success).toBe(false);
  });

  // An IP literal: the public-address check then needs no DNS.
  const site = { url: "https://93.184.215.14", username: "naya", password: "abcd efgh ijkl mnop" };

  test("a blog goes to WordPress: the cover uploaded first, then the post with it as featured image", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      const url = String(input);
      const data = url.endsWith("/wp/v2/media") ? { id: 31 } : url.endsWith("/wp/v2/posts") ? { id: 77, link: "https://93.184.215.14/cara-umkm/" } : { id: 31 };
      return new Response(JSON.stringify(data), { status: 201, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      const cover = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
      expect(await publishArticle(site, { title: "Cara UMKM Memilih Kasir!", body: "## Kenapa\n\nKarena **cepat**.", excerpt: "Ringkas", cover, status: "draft" })).toEqual({ mediaId: "77", permalink: "https://93.184.215.14/cara-umkm/" });
      expect(calls.map((call) => call.url)).toEqual(["https://93.184.215.14/wp-json/wp/v2/media", "https://93.184.215.14/wp-json/wp/v2/media/31", "https://93.184.215.14/wp-json/wp/v2/posts"]);
      const upload = new Headers(calls[0]!.init!.headers);
      expect(upload.get("content-disposition")).toBe('attachment; filename="cara-umkm-memilih-kasir.jpg"');
      expect(upload.get("authorization")).toBe(`Basic ${Buffer.from("naya:abcd efgh ijkl mnop").toString("base64")}`);
      expect(calls[0]!.init!.redirect).toBe("manual");
      const post = JSON.parse(String(calls[2]!.init!.body));
      expect(post).toMatchObject({ title: "Cara UMKM Memilih Kasir!", excerpt: "Ringkas", status: "draft", featured_media: 31 });
      expect(post.content).toContain("<h2>Kenapa</h2>");
      expect(post.content).toContain("<strong>cepat</strong>");
    } finally {
      globalThis.fetch = original;
    }
  });

  test("a WordPress account must write posts and upload files; a wrong password and a redirect are readable", async () => {
    const original = globalThis.fetch;
    const answer = (data: unknown, status = 200, headers: Record<string, string> = {}) => (async () => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } })) as unknown as typeof fetch;
    const respond = (data: unknown) => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
    try {
      globalThis.fetch = (async (input: string | URL) => String(input).endsWith("/wp-json/")
        ? respond({ name: "Blog Digdaya" })
        : respond({ name: "Naya", capabilities: { edit_posts: true, upload_files: true, publish_posts: false } })) as typeof fetch;
      expect(await wordpressAccount(site, "draft")).toEqual({ siteName: "Blog Digdaya", userName: "Naya" });
      await expect(wordpressAccount(site, "publish")).rejects.toThrow("tidak bisa menerbitkan");
      globalThis.fetch = answer({ capabilities: { read: true } });
      await expect(wordpressAccount(site, "draft")).rejects.toThrow("Author, Editor, atau Administrator");
      globalThis.fetch = answer({ code: "incorrect_password", message: "x" }, 401);
      await expect(wordpressAccount(site, "draft")).rejects.toThrow("Username atau Application Password WordPress salah.");
      globalThis.fetch = answer({ code: "rest_no_route" }, 404);
      await expect(wordpressAccount(site, "draft")).rejects.toThrow("REST API WordPress tidak ditemukan");
      globalThis.fetch = answer({}, 301, { location: "https://www.blog.digdaya.co/wp-json/wp/v2/users/me" });
      await expect(wordpressAccount(site, "draft")).rejects.toThrow("mengalihkan ke https://www.blog.digdaya.co");
      await expect(wordpressAccount({ ...site, url: "https://127.0.0.1" }, "draft")).rejects.toThrow("server publik");
    } finally {
      globalThis.fetch = original;
    }
  });

  test("the article's Markdown becomes HTML for WordPress", () => {
    expect(articleHtml("Halo *dunia*")).toBe("<p>Halo <em>dunia</em></p>\n");
  });

  test("posting needs the API's public https address", () => {
    expect(apiPublicUrl({ API_PUBLIC_URL: "https://api.digdaya.co/" })).toBe("https://api.digdaya.co");
    expect(apiPublicUrl({ API_PUBLIC_URL: "http://localhost:4000" })).toBeNull();
    expect(apiPublicUrl({})).toBeNull();
  });

  test("the worker reports done with a caption, or failed with an error", () => {
    expect(nayaVideoFinishSchema.parse({ status: "done", title: "Hemat", caption: "#hemat" })).toMatchObject({ status: "done" });
    expect(nayaVideoFinishSchema.safeParse({ status: "failed" }).success).toBe(false);
    expect(nayaVideoFinishSchema.parse({ status: "done", title: "CRM", caption: "Ringkas", body: "## Kenapa CRM\n\nKarena…" })).toMatchObject({ body: "## Kenapa CRM\n\nKarena…" });
    expect(nayaVideoFinishSchema.parse({ status: "done", caption: "Promo", hashtags: "#umkm #promo" })).toMatchObject({ hashtags: "#umkm #promo" });
    expect(nayaVideoFinishSchema.safeParse({ status: "running" }).success).toBe(false);
  });
});

describe("agent tokens", () => {
  test("names are short and plain; scopes default to read", () => {
    expect(createApiTokenSchema.parse({ name: " sales " })).toEqual({ name: "sales", scopes: ["mcp:read"] });
    expect(createApiTokenSchema.safeParse({ name: "" }).success).toBe(false);
    expect(createApiTokenSchema.safeParse({ name: "a<script>" }).success).toBe(false);
    expect(createApiTokenSchema.safeParse({ name: "sales", scopes: ["mcp:write"] }).success).toBe(false);
  });
});

describe("mcp protocol", () => {
  const echo: McpTool<{ workspaceId: string; tokenId: string; scopes: string[] }> = {
    name: "echo",
    description: "Echo",
    inputSchema: { type: "object", properties: { text: { type: "string" } } },
    run: async (args, ctx) => ({ text: `${ctx.workspaceId}:${String(args.text)}` }),
  };
  const broken: McpTool<{ workspaceId: string; tokenId: string; scopes: string[] }> = {
    ...echo,
    name: "broken",
    run: async () => {
      throw new Error("boom");
    },
  };
  const ctx = { workspaceId: "ws1", tokenId: "t1", scopes: ["mcp:read"] };

  test("initialize agrees on a supported version and announces tools", async () => {
    const reply = (await handleRpc(
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
      [echo],
      ctx,
    )) as { result: { protocolVersion: string; capabilities: object } };
    expect(reply.result.protocolVersion).toBe("2025-06-18");
    expect(reply.result.capabilities).toEqual({ tools: { listChanged: false } });

    const unknown = (await handleRpc(
      { jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } },
      [echo],
      ctx,
    )) as { result: { protocolVersion: string } };
    expect(unknown.result.protocolVersion).toBe("2025-11-25");
  });

  test("notifications get no reply; unknown methods and tools are errors", async () => {
    expect(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, [echo], ctx)).toBeNull();
    expect(await handleRpc({ jsonrpc: "2.0", id: 3, method: "resources/list" }, [echo], ctx)).toEqual({
      jsonrpc: "2.0",
      id: 3,
      error: { code: -32601, message: "Method not found: resources/list" },
    });
    const missing = (await handleRpc(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nope" } },
      [echo],
      ctx,
    )) as { error: { code: number } };
    expect(missing.error.code).toBe(-32602);
    expect(await handleRpc("garbage", [echo], ctx)).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid Request" },
    });
  });

  test("tools run with the caller's workspace; failures come back as tool errors", async () => {
    expect(
      await handleRpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "echo", arguments: { text: "hi" } } }, [echo], ctx),
    ).toEqual({ jsonrpc: "2.0", id: 5, result: { content: [{ type: "text", text: "ws1:hi" }], isError: false } });
    expect(await handleRpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "broken" } }, [broken], ctx)).toEqual({
      jsonrpc: "2.0",
      id: 6,
      result: { content: [{ type: "text", text: "Error: boom" }], isError: true },
    });
  });

  test("daily's tools are read-only and listed with object schemas", async () => {
    const reply = (await handleRpc({ jsonrpc: "2.0", id: 7, method: "tools/list" }, READ_TOOLS, ctx)) as {
      result: { tools: { name: string; inputSchema: { type: string } }[] };
    };
    expect(reply.result.tools.map((t) => t.name)).toEqual([
      "list_projects",
      "list_team",
      "standup_today",
      "daily_report",
      "weekly_report",
      "idle_members",
    ]);
    expect(reply.result.tools.every((t) => t.inputSchema.type === "object")).toBe(true);
  });

  test("dates are validated before any query", async () => {
    const reply = (await handleRpc(
      { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "daily_report", arguments: { date: "kemarin" } } },
      READ_TOOLS,
      ctx,
    )) as { result: { content: { text: string }[]; isError: boolean } };
    expect(reply.result.isError).toBe(true);
    expect(reply.result.content[0]!.text).toBe("Error: date must be YYYY-MM-DD");
  });
});

describe("ops", () => {
  test("only whitelisted service names count", () => {
    expect(opsServices({ OPS_SERVICES: "api, web ,Bad Name,../x,worker" })).toEqual(["api", "web", "worker"]);
    expect(OPS_TOOLS.map((t) => [t.name, t.scope])).toEqual([
      ["ops_status", "ops:read"],
      ["ops_logs", "ops:read"],
      ["ops_restart", "ops:restart"],
    ]);
  });

  test("log lines lose secrets, credentials in URLs, JWTs and phone numbers", () => {
    const line =
      "connect postgres://ta:s3cretpw@postgres:5432/db key=AIzaSyA1234567890abcdefghijklmn token=abc123 Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlZm9v from 081229822979";
    const clean = redactSecrets(line);
    for (const secret of ["s3cretpw", "AIzaSyA1234567890", "abc123", "eyJhbGciOiJIUzI1NiJ9", "081229822979"]) {
      expect(clean).not.toContain(secret);
    }
    expect(clean).toContain("postgres://ta:[redacted]@postgres:5432/db");
  });

  test("docker's multiplexed log frames are joined; TTY logs pass through", () => {
    const frame = (stream: number, text: string) => {
      const body = new TextEncoder().encode(text);
      const header = new Uint8Array(8);
      header[0] = stream;
      new DataView(header.buffer).setUint32(4, body.length);
      return [...header, ...body];
    };
    expect(demuxLogs(new Uint8Array([...frame(1, "line one\n"), ...frame(2, "line two\n")]))).toBe("line one\nline two\n");
    expect(demuxLogs(new TextEncoder().encode("plain tty log\n"))).toBe("plain tty log\n");
  });

  test("status lists only the whitelisted services of the project", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      Response.json([
        { Id: "1", Names: ["/x-api-1"], State: "running", Status: "Up 2 hours", Image: "ghcr.io/o/team-assistant-api:abc", Labels: { "com.docker.compose.service": "api", "com.docker.compose.project": "ta" } },
        { Id: "2", Names: ["/x-postgres-1"], State: "running", Status: "Up", Image: "postgres:16", Labels: { "com.docker.compose.service": "postgres", "com.docker.compose.project": "ta" } },
        { Id: "3", Names: ["/other-api-1"], State: "exited", Status: "Exited", Image: "x", Labels: { "com.docker.compose.service": "api", "com.docker.compose.project": "other" } },
      ])) as unknown as typeof fetch;
    try {
      expect(await opsStatus({ DOCKER_PROXY_URL: "http://proxy:2375", OPS_SERVICES: "api,web", OPS_COMPOSE_PROJECT: "ta" } as NodeJS.ProcessEnv)).toEqual([
        { service: "api", state: "running", status: "Up 2 hours", image: "team-assistant-api:abc" },
      ]);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("naya permissions", () => {
  const agent = (profile: string, chatRoles: string[], hasKey = true): NayaAgent => ({
    profile,
    displayName: profile,
    description: null,
    chatRoles,
    isLead: profile === "naya",
    hasKey,
    apiKeyHint: hasKey ? "abcd" : null,
  });
  const agents = [agent("naya", ["Owner", "Admin"]), agent("sales", ["Owner", "Admin", "PM"]), agent("nokey", ["PM"], false)];

  test("roles decide instructing, reviewing, commenting and chatting", () => {
    expect(nayaPermissions("PM", agents)).toMatchObject({ instruct: true, review: true, comment: true, manageAgents: false, chat: ["sales"] });
    expect(nayaPermissions("Employee", agents)).toMatchObject({ instruct: false, review: false, comment: true, see: { allTasks: false, agents: false, calendar: false, usage: false, videos: false, jobs: false, radar: false, ideas: false, brands: false } });
    expect(nayaPermissions("PM", agents).see).toEqual({ allTasks: true, agents: true, calendar: true, usage: true, videos: false, jobs: true, radar: true, ideas: true, brands: true });
    expect(nayaPermissions("Admin", agents).see.videos).toBe(true);
    expect(nayaPermissions("Owner", agents).see.videos).toBe(true);
    expect(nayaPermissions("Admin", agents).see.jobs).toBe(true);
    expect(nayaPermissions("Owner", agents)).toMatchObject({ manageAgents: true, chat: ["naya", "sales"] });
    expect(nayaPermissions(null, agents)).toMatchObject({ instruct: false, review: false, comment: false, chat: [] });
  });

  test("Owner, Admin and PM archive and restore; only Owner and Admin delete", () => {
    expect(["Owner", "Admin", "PM", "Employee", null].map((role) => [role, nayaPermissions(role, agents).archive, nayaPermissions(role, agents).delete])).toEqual([
      ["Owner", true, true],
      ["Admin", true, true],
      ["PM", true, false],
      ["Employee", false, false],
      [null, false, false],
    ]);
  });
});

describe("naya chat", () => {
  test("profiles share one Hermes listener", () => {
    const previous = process.env.HERMES_API_URL;
    process.env.HERMES_API_URL = "http://hermes:8642/";
    try {
      expect(chatEndpoint("default")).toBe("http://hermes:8642/v1");
      expect(chatEndpoint("sales")).toBe("http://hermes:8642/p/sales/v1");
    } finally {
      if (previous === undefined) delete process.env.HERMES_API_URL;
      else process.env.HERMES_API_URL = previous;
    }
  });

  test("answer text and tool progress pass on; reasoning and secrets stay out", async () => {
    const sse = [
      ": keepalive",
      'data: {"choices":[{"delta":{"reasoning_content":"thinking…"}}]}',
      "",
      "event: hermes.tool.progress",
      'data: {"emoji":"🔎","label":"web_search key sk-abcdefghijklmnopqrstuv"}',
      "",
      'data: {"choices":[{"delta":{"content":"Halo "}}]}',
      "",
      'data: {"choices":[{"delta":{"content":"Fardan"}}]}',
      "",
      "data: [DONE]",
      "",
    ].join("\n");
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sse));
        controller.close();
      },
    });
    const events: [string, Record<string, unknown>][] = [];
    await relayStream(body, (event, data) => {
      events.push([event, data]);
    });
    expect(events.map(([event]) => event)).toEqual(["tool", "delta", "delta"]);
    expect(String(events[0]![1].label)).not.toContain("sk-abcdefghijklmnopqrstuv");
    expect(events.slice(1).map(([, data]) => data.text).join("")).toBe("Halo Fardan");
  });
});

describe("naya attachments", () => {
  test("files stream through from the bridge; refusals keep their status", async () => {
    const { bridge } = await import("./modules/naya/bridge.js");
    const original = globalThis.fetch;
    const env = { url: process.env.HERMES_BRIDGE_URL, token: process.env.BRIDGE_TOKEN };
    process.env.HERMES_BRIDGE_URL = "http://hermes:8700";
    process.env.BRIDGE_TOKEN = "bridge-token-for-tests";
    const seen: string[] = [];
    globalThis.fetch = (async (url: string) => {
      seen.push(String(url));
      if (String(url).endsWith("/2")) return new Response(JSON.stringify({ error: "Lampiran di luar folder Hermes." }), { status: 403 });
      if (String(url).endsWith("/3")) return new Response(JSON.stringify({ error: "Lampiran terlalu besar" }), { status: 413 });
      return new Response("1. Indofood\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }) as unknown as typeof fetch;
    try {
      const file = await bridge.attachment("t_3a25786b", "1", "sales");
      expect(await file.text()).toBe("1. Indofood\n");
      expect(seen[0]).toBe("http://hermes:8700/tasks/t_3a25786b/attachments/1?board=sales");
      await expect(bridge.attachment("t_3a25786b", "2")).rejects.toMatchObject({ status: 403 });
      await expect(bridge.attachment("t_3a25786b", "3")).rejects.toMatchObject({ status: 400 });
    } finally {
      globalThis.fetch = original;
      process.env.HERMES_BRIDGE_URL = env.url;
      process.env.BRIDGE_TOKEN = env.token;
      if (env.url === undefined) delete process.env.HERMES_BRIDGE_URL;
      if (env.token === undefined) delete process.env.BRIDGE_TOKEN;
    }
  });
});

describe("team avatars from today's standup", () => {
  test("a plan splits into one card per line, bullet or number", () => {
    expect(splitTasks("Hari ini:\n- Fix login\n- Review PR #12")).toEqual(["Fix login", "Review PR #12"]);
    expect(splitTasks("1. Invoice export 2. Deploy staging")).toEqual(["Invoice export", "Deploy staging"]);
    expect(splitTasks("Slicing dashboard; meeting klien")).toEqual(["Slicing dashboard", "meeting klien"]);
    expect(splitTasks("")).toEqual([]);
  });

  test("without allTasks, colleagues keep their avatar but not their plan", () => {
    const task = { title: "Fix login", status: "doing" as const };
    const member = (id: string) => ({ id, name: id, team: null, shift: "day", date: "2026-11-26", presence: "working" as const, offShift: false, tasks: [task] });
    const seen = withOwnTasks([member("me"), member("other")], "me");
    expect(seen.map((m) => [m.id, m.presence, m.tasks.length])).toEqual([["me", "working", 1], ["other", "working", 0]]);
    expect(withOwnTasks([member("other")], null)[0]!.tasks).toEqual([]);
  });

  test("exploration or standby only means santai; any real task means working", () => {
    expect(teamPresence(undefined, { today: "Standby" })).toBe("standby");
    expect(teamPresence(undefined, { today: "- Eksplorasi Three.js\n- stand by nunggu klien" })).toBe("standby");
    expect(teamPresence(undefined, { today: "Belum ada task" })).toBe("standby");
    expect(teamPresence(undefined, { today: "- Fix invoice bug\n- explore chart libs" })).toBe("working");
    expect(teamPresence(undefined, {})).toBe("absent");
  });

  test("checking out (or missing it) ends the shift", () => {
    expect(teamPresence({ checkoutStatus: "completed" }, { today: "Fix login" })).toBe("resting");
    expect(teamPresence({ checkoutStatus: "missed" }, { today: "Fix login" })).toBe("resting");
    expect(teamPresence({ checkoutStatus: "pending" }, { today: "Fix login" })).toBe("working");
  });

  test("the night shift is off between its checkout and its standup", () => {
    // Asia/Jakarta is UTC+7.
    const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 10, 27, hour - 7, minute));
    expect(offNightShift("night", "Asia/Jakarta", at(14))).toBe(true);
    expect(offNightShift("night", "Asia/Jakarta", at(7))).toBe(true);
    expect(offNightShift("night", "Asia/Jakarta", at(6, 59))).toBe(false);
    expect(offNightShift("night", "Asia/Jakarta", at(19))).toBe(false);
    expect(offNightShift("night", "Asia/Jakarta", at(23))).toBe(false);
    expect(offNightShift("day", "Asia/Jakarta", at(14))).toBe(false);
  });

  test("the kanban moves done work and adds blockers at checkout", () => {
    const answers = { today: "- Fix login\n- Invoice export", done: "- Fix login", blockers: "Menunggu akses server" };
    expect(teamTasks(answers, false)).toEqual([
      { title: "Fix login", status: "doing" },
      { title: "Invoice export", status: "doing" },
      { title: "Menunggu akses server", status: "blocked" },
    ]);
    expect(teamTasks({ ...answers, blockers: "tidak ada kendala" }, true)).toEqual([
      { title: "Invoice export", status: "doing" },
      { title: "Fix login", status: "done" },
    ]);
  });
});

describe("operator workspace", () => {
  const operator = "9864c638-5d06-4768-9f6d-4a18880ee152";
  test("only the configured workspace reaches Hermes and ops", () => {
    const env = { NODE_ENV: "production", OPERATOR_WORKSPACE_ID: operator };
    expect(isOperatorWorkspace(operator, env)).toBe(true);
    expect(isOperatorWorkspace("0cbaa5f1-d8ec-4490-a3e6-3aa655880a11", env)).toBe(false);
  });

  test("unset, production lets nobody in and development everybody", () => {
    expect(isOperatorWorkspace(operator, { NODE_ENV: "production" })).toBe(false);
    expect(isOperatorWorkspace(operator, { NODE_ENV: "production", OPERATOR_WORKSPACE_ID: " " })).toBe(false);
    expect(isOperatorWorkspace(operator, { NODE_ENV: "development" })).toBe(true);
  });
});

describe("brand bible", () => {
  const brand = nayaBrandSchema.parse({
    name: "Digdaya",
    legalName: "PT Digdaya Inovasi Gemilang",
    tagline: "Orchestrating Visionary Solutions",
    toneFormal: 2,
    toneTechnical: 8,
    requiredWords: ["Ajakan konsultasi di penutup"],
    bannedWords: ["termurah"],
    claims: [
      { claim: "20.000+ pengguna produk Digdaya", source: "digdaya.co", status: "allowed" },
      { claim: "Waktu rekap order turun 60%", status: "needs_proof" },
    ],
    colors: ["#1F6FEB"],
    fonts: "Urbanist",
  });

  test("the prompt carries voice, words, only the allowed claims, and visuals", () => {
    const prompt = nayaBrandPrompt(brand);
    expect(prompt).toContain("PANDUAN BRAND: Digdaya");
    expect(prompt).toContain("cenderung formal");
    expect(prompt).toContain("cenderung awam");
    expect(prompt).toContain("WAJIB: Ajakan konsultasi di penutup");
    expect(prompt).toContain("DILARANG: termurah");
    expect(prompt).toContain("Boleh dipakai: 20.000+ pengguna produk Digdaya (sumber: digdaya.co)");
    expect(prompt).not.toContain("rekap order");
    expect(prompt).toContain("#1F6FEB");
    expect(nayaBrandCompleteness(brand)).toBeGreaterThan(0);
    expect(nayaBrandCompleteness(brand)).toBeLessThan(100);
  });

  test("a task names its brand with a marker line the worker reads back", () => {
    const id = "0b7c6f1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";
    const marker = nayaBrandMarker({ id, name: "Klien [A]" });
    expect(marker).toBe(`Brand: Klien  A  [brand:${id}]`);
    expect(nayaBrandIdIn(`Buat landing page\n\n${marker}`)).toBe(id);
    expect(nayaBrandIdIn("no brand here")).toBeNull();
    expect(nayaInstructionSchema.safeParse({ title: "x", brandId: "nope" }).success).toBe(false);
  });

  test("the bible is validated", () => {
    expect(nayaBrandSchema.safeParse({ name: "" }).success).toBe(false);
    expect(nayaBrandSchema.safeParse({ name: "A", colors: ["blue"] }).success).toBe(false);
    expect(nayaBrandSchema.safeParse({ name: "A", logoUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(nayaBrandSchema.safeParse({ name: "A", toneWarm: 11 }).success).toBe(false);
  });
});
