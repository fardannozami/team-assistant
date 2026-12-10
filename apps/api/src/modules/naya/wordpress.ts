import { Marked } from "marked";
import type { NayaWordPressPostStatus as WordPressPostStatus } from "@repo/shared";
import { publicFetch } from "../../lib/net.js";

// WordPress publishing (REST API, /wp-json/wp/v2): a blog article becomes a post, its cover the post's
// featured image. Signs in with a WordPress username and an Application Password (Users › Profile ›
// Application Passwords), sent as Basic auth, so the site must be on HTTPS. The user needs
// edit_posts and upload_files (Author or above); posting straight to "publish" also needs publish_posts.

export class WordPressError extends Error {}

export type WordPressSite = { url: string; username: string; password: string };

const marked = new Marked({ gfm: true });

/**
 * The site's address as WordPress serves it: https only (the password travels in every request),
 * no query, hash or trailing slash, and no wp-admin or wp-json part someone pasted along.
 */
export function wordpressBaseUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new WordPressError("Alamat situs WordPress tidak valid.");
  }
  if (url.protocol !== "https:") throw new WordPressError("Alamat situs WordPress harus HTTPS.");
  if (url.username || url.password) throw new WordPressError("Alamat situs tidak boleh berisi username atau password.");
  const path = url.pathname.replace(/\/(wp-admin|wp-json|wp-login\.php)(\/.*)?$/, "").replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

async function wp<T>(site: WordPressSite, path: string, init: { method?: "GET" | "POST"; json?: unknown; file?: { blob: Blob; name: string } } = {}): Promise<T> {
  const url = `${site.url}/wp-json${path}`;
  const headers: Record<string, string> = { authorization: `Basic ${Buffer.from(`${site.username}:${site.password}`).toString("base64")}`, accept: "application/json" };
  let body: BodyInit | undefined;
  if (init.file) {
    headers["content-type"] = init.file.blob.type || "application/octet-stream";
    headers["content-disposition"] = `attachment; filename="${init.file.name}"`;
    body = init.file.blob;
  } else if (init.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  let response: Response;
  try {
    // Checked on every request (the address is the admin's, but DNS can change), and no redirects:
    // following one could send the password to another host.
    response = await publicFetch(url, { method: init.method ?? "GET", headers, body, redirect: "manual", signal: AbortSignal.timeout(init.file ? 5 * 60_000 : 30_000) });
  } catch (error) {
    if ((error as Error).message.endsWith("does not resolve to a public address")) {
      throw new WordPressError("Alamat situs WordPress tidak mengarah ke server publik.");
    }
    throw new WordPressError("Situs WordPress tidak bisa dihubungi. Coba lagi nanti.");
  }
  if (response.status >= 300 && response.status < 400) throw new WordPressError(`Situs WordPress mengalihkan ke ${response.headers.get("location") ?? "alamat lain"}; pakai alamat itu.`);
  const data = (await response.json().catch(() => undefined)) as (T & { code?: string; message?: string }) | undefined;
  if (!response.ok || data === undefined) throw wordpressError(response.status, data);
  return data;
}

function wordpressError(status: number, data?: { code?: string; message?: string }): WordPressError {
  if (status === 401 || data?.code === "incorrect_password" || data?.code === "invalid_username") return new WordPressError("Username atau Application Password WordPress salah.");
  if (status === 404 && (!data?.code || data.code === "rest_no_route")) return new WordPressError("REST API WordPress tidak ditemukan di alamat ini.");
  if (status === 403) return new WordPressError(`WordPress menolak: ${data?.message ?? "akun ini tidak punya izin"}.`);
  return new WordPressError(`WordPress menolak: ${data?.message ?? `HTTP ${status}`}`);
}

/**
 * Checks the address and the account before they are saved: the account must be able to write posts
 * and upload the cover, and to publish when posts go live right away. Returns the site's name.
 */
export async function wordpressAccount(site: WordPressSite, status: WordPressPostStatus): Promise<{ siteName: string; userName: string }> {
  const me = await wp<{ name?: string; capabilities?: Record<string, boolean> }>(site, "/wp/v2/users/me?context=edit");
  const can = me.capabilities ?? {};
  if (!can.edit_posts || !can.upload_files) throw new WordPressError("Akun WordPress ini tidak bisa menulis post atau mengunggah gambar. Pakai akun Author, Editor, atau Administrator.");
  if (status === "publish" && !can.publish_posts) throw new WordPressError("Akun WordPress ini tidak bisa menerbitkan post. Pilih kirim sebagai draft, atau pakai akun Author ke atas.");
  const info = await wp<{ name?: string }>(site, "/").catch(() => ({ name: undefined }));
  return { siteName: info.name || new URL(site.url).hostname, userName: me.name ?? site.username };
}

/** The article as HTML for the post's content. */
export const articleHtml = (markdown: string) => marked.parse(markdown, { async: false });

/**
 * Posts an article: uploads the cover to the media library, then creates the post with it as the
 * featured image and the summary as the excerpt. Returns the post's id and link.
 */
export async function publishArticle(site: WordPressSite, input: { title: string; body: string; excerpt: string | null; cover: Blob; status: WordPressPostStatus }): Promise<{ mediaId: string; permalink: string | null }> {
  const media = await wp<{ id?: number }>(site, "/wp/v2/media", { method: "POST", file: { blob: input.cover, name: `${slug(input.title)}.jpg` } });
  if (!media.id) throw new WordPressError("WordPress tidak mengembalikan id gambar sampul.");
  // The alt text is a nicety; the post goes up without it.
  await wp(site, `/wp/v2/media/${media.id}`, { method: "POST", json: { alt_text: input.title } }).catch(() => undefined);
  const post = await wp<{ id?: number; link?: string }>(site, "/wp/v2/posts", {
    method: "POST",
    json: { title: input.title, content: articleHtml(input.body), excerpt: input.excerpt ?? "", status: input.status, featured_media: media.id },
  });
  if (!post.id) throw new WordPressError("WordPress tidak mengembalikan id post.");
  return { mediaId: String(post.id), permalink: post.link ?? null };
}

/** A file name from the title: lowercase ASCII words joined by dashes. */
function slug(title: string): string {
  return title.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/[\s_-]+/g, "-").slice(0, 60) || "blog";
}
