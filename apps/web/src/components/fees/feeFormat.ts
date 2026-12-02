import type { EmployeeLead, FeeGroup } from "../../api";
import { localIsoDate } from "../../dates";

export const GROUP_LABEL: Record<FeeGroup, string> = {
  pm: "PM & Sales",
  maker: "Designer / Developer",
  lead_design: "Lead Designer",
  lead_development: "Lead Developer",
};
export const LEAD_LABEL: Record<EmployeeLead, string> = { design: "Lead Design", development: "Lead Development", developer: "Developer", designer: "Designer", pm_sales: "PM & Sales" };
export const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const inputClass =
  "min-h-12 rounded-xl border border-border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none";

// Same presets as the Projects page; editing a date by hand makes it "custom".
export type Period = "this_month" | "last_month" | "custom";
export const PERIOD_LABEL: Record<Period, string> = { this_month: "Bulan ini", last_month: "Bulan lalu", custom: "Custom" };
export function periodRange(p: Period): [string, string] | null {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === "this_month") return [localIsoDate(new Date(y, m, 1)), localIsoDate(new Date(y, m + 1, 0))];
  if (p === "last_month") return [localIsoDate(new Date(y, m - 1, 1)), localIsoDate(new Date(y, m, 0))];
  return null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const sum = (ns: number[]) => round2(ns.reduce((s, n) => s + n, 0));

export function money(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
}
export function formatDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
