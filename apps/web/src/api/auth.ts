import { API_BASE, request, setToken } from "./client";

export const authApi = {
  logout: () => setToken(null),

  providers: () =>
    request<{ google: boolean; nayaUrl: string | null }>("/auth/providers").catch(() => ({ google: false, nayaUrl: null })),

  /** A one-time link that opens Naya already signed in. */
  nayaLink: () => request<{ url: string }>("/auth/link", { method: "POST", body: JSON.stringify({ app: "naya" }) }),

  googleLoginUrl: `${API_BASE}/auth/google`,

  me: () => request<Me>("/auth/me"),
};

export type InvitableRole = "Admin" | "Manager" | "PM";

export interface WebUser {
  id: string;
  name: string;
  email: string;
  role: string | null;
  isActive: boolean;
  isOwner: boolean;
}

export interface WebInvite {
  id: string;
  email: string;
  role: string;
  invitedBy: string | null;
  expiresAt: string;
}

export interface InviteInfo {
  email: string;
  role: string;
  workspaceName: string;
  expiresAt: string;
}

export const usersApi = {
  list: () => request<{ users: WebUser[]; invites: WebInvite[] }>("/users"),
  invite: (email: string, role: InvitableRole) =>
    request<{ invite: WebInvite; url: string }>("/users/invites", {
      method: "POST",
      body: JSON.stringify({ email, role }),
    }),
  revoke: (id: string) => request<{ revoked: boolean }>(`/users/invites/${id}`, { method: "DELETE" }),
  update: (id: string, input: { role?: InvitableRole; isActive?: boolean }) =>
    request<WebUser>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  inviteInfo: (token: string) => request<InviteInfo>(`/users/invites/info/${encodeURIComponent(token)}`),
};

export interface Me {
  user: { name: string; email: string; role: string | null };
  workspace: { id: string; name: string };
}

const OAUTH_ERRORS: Record<string, string> = {
  not_registered: "Akun Google ini belum terdaftar, belum diundang, atau sudah dinonaktifkan.",
  unverified_email: "Email Google Anda belum terverifikasi.",
  cancelled: "Login dengan Google dibatalkan.",
  invalid_state: "Sesi login kedaluwarsa. Silakan coba lagi.",
  google_error: "Google tidak merespons. Silakan coba lagi.",
};

/** Reads the token or error the Google OAuth callback put in the URL hash. */
export function consumeOAuthRedirect(): string {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get("token");
  const error = params.get("auth_error");
  if (!token && !error) return "";
  history.replaceState(null, "", window.location.pathname + window.location.search);
  if (token) setToken(token);
  return error ? (OAUTH_ERRORS[error] ?? "Login dengan Google gagal.") : "";
}
