/**
 * Typed HTTP client for the Team Assistant API.
 *
 * Uses fetch with an absolute base URL (VITE_API_URL, default http://localhost:4000).
 * The JWT is read from localStorage and sent as a Bearer header on every request.
 * A 401 response clears the token and notifies the shell so the user is returned
 * to the login page.
 */

export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:4000";

const TOKEN_KEY = "ta_token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Storage unavailable; ignore.
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly body?: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

type UnauthHandler = () => void;
const unauthHandlers = new Set<UnauthHandler>();

/** Register a handler (typically the shell) that runs when a request returns 401. */
export function onUnauthorized(handler: UnauthHandler): () => void {
  unauthHandlers.add(handler);
  return () => unauthHandlers.delete(handler);
}

function triggerUnauthorized(): void {
  for (const handler of unauthHandlers) handler();
}

// Only the first 401 for the current token ends the session: concurrent
// requests that fail after it (or a stale one from an older token) stay quiet.
function handleUnauthorized(res: Response, token: string | null): void {
  if (res.status === 401 && token && getToken() === token) {
    setToken(null);
    triggerUnauthorized();
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.headers) {
    const extra = init.headers as Record<string, string>;
    for (const [key, value] of Object.entries(extra)) {
      headers[key] = value;
    }
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch (err) {
    throw new ApiError(
      0,
      `Couldn't reach the API at ${API_BASE}. Make sure the backend is running.`,
      err
    );
  }

  let body: unknown = null;
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  } else {
    body = await res.text();
  }

  handleUnauthorized(res, token);

  if (!res.ok) {
    let message =
      (body as { error?: string } | null)?.error ??
      `The request failed (${res.status}). Please try again.`;
    // requireRole answers a bare "Forbidden"; specific messages are kept.
    if (res.status === 403 && message === "Forbidden") {
      message = "Kamu tidak punya akses untuk tindakan ini.";
    }
    throw new ApiError(res.status, message, body);
  }

  return body as T;
}

/** A POST answered with a file (e.g. a PDF), as a Blob. */
export async function requestBlob(path: string, payload: unknown): Promise<Blob> {
  const token = getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: "POST", headers, body: JSON.stringify(payload) });
  } catch (err) {
    throw new ApiError(0, `Couldn't reach the API at ${API_BASE}. Make sure the backend is running.`, err);
  }
  handleUnauthorized(res, token);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(res.status, body?.error ?? `The request failed (${res.status}). Please try again.`, body);
  }
  return res.blob();
}

export async function apiHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`);
    return res.ok;
  } catch {
    return false;
  }
}
