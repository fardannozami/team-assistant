import { ApiError, type Project } from "../../api";

export type Totals = Record<string, number>; // per currency
export const add = (t: Totals, currency: string, n: number) => {
  t[currency] = Math.round(((t[currency] ?? 0) + n) * 100) / 100;
};
export const round2 = (n: number) => Math.round(n * 100) / 100;

export function message(err: unknown, fallback: string) {
  if (err instanceof ApiError && err.status === 403) return "Hanya PM, Admin, atau Owner yang bisa mengelola project.";
  return err instanceof ApiError ? err.message : fallback;
}

export function money(n: number, currency: string) {
  try {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency, maximumFractionDigits: 2 }).format(n || 0);
  } catch {
    return `${currency} ${(n || 0).toLocaleString("id-ID")}`;
  }
}
export function formatTotals(t: Totals) {
  const entries = Object.entries(t);
  return entries.length ? entries.map(([c, n]) => money(n, c)).join(" + ") : money(0, "USD");
}
export function formatDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
export function dateRange(p: Project) {
  if (!p.startDate && !p.endDate) return "Tanggal belum diisi";
  return `${p.startDate ? formatDate(p.startDate) : "?"} – ${p.endDate ? formatDate(p.endDate) : "sekarang"}`;
}
