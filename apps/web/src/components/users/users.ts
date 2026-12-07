import { ApiError, showToast, type InvitableRole } from "../../api";

export type CreatedInvite = { email: string; role: string; url: string };

export const ROLE_HELP: Record<InvitableRole, string> = {
  Admin: "Admin: mengelola anggota, jadwal, WhatsApp, AI, integrasi, dan pengguna lain (kecuali Owner).",
  Manager: "Manager: melihat anggota, standup, dan laporan tanpa bisa mengubah pengaturan.",
  PM: "PM: di dashboard hanya mengisi project dan pembagian fee; di Naya memakai Job Analyzer. Hubungkan ke anggotanya agar bisa masuk juga lewat WhatsApp.",
};
export const inputClass =
  "min-h-12 rounded-xl border border-border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20";

export function message(err: unknown, fallback: string) {
  if (err instanceof ApiError && err.status === 403) return "Hanya Owner atau Admin yang bisa mengelola pengguna.";
  return err instanceof ApiError ? err.message : fallback;
}

export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast("Link disalin.", "success");
  } catch {
    showToast("Tidak bisa menyalin otomatis; pilih dan salin link-nya.", "error");
  }
}

export function whatsappLink(c: CreatedInvite, workspaceName: string | undefined) {
  const workspace = workspaceName ?? "Team Assistant";
  const text = `Halo! Kamu diundang sebagai ${c.role} di ${workspace} (Team Assistant). Buka link ini lalu masuk dengan akun Google ${c.email}:\n${c.url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function date(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
