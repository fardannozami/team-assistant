import type { EmployeeLead, FeeGroup, PaymentType, ProjectMemberRole, ProjectType } from "../../api";
import { localIsoDate } from "../../dates";

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = { development: "Development", design: "Design" };
export const PAYMENT_TYPE_LABEL: Record<PaymentType, string> = { fixed: "Fixed", hourly: "Hourly" };
export const MEMBER_ROLES: { id: ProjectMemberRole; label: string }[] = [
  { id: "pm_sales", label: "PM & Sales" },
  { id: "designer", label: "Designer" },
  { id: "developer", label: "Developer" },
];
// Which member roles a project type has, and which positions (Posisi anggota) fill each.
export const TYPE_ROLES: Record<ProjectType, ProjectMemberRole[]> = {
  development: ["pm_sales", "developer"],
  design: ["pm_sales", "designer"],
};
export const ROLE_POSITIONS: Record<ProjectMemberRole, EmployeeLead[]> = {
  pm_sales: ["pm_sales"],
  developer: ["developer", "development"],
  designer: ["designer", "design"],
};
export const inputClass =
  "min-h-12 rounded-xl border border-border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none";
export const labelClass = "mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-text-dim";

// Date filter: a preset fills the range; editing a date by hand makes it "custom".
export type Period = "this_month" | "last_month" | "this_year" | "all" | "custom";
export const PERIOD_LABEL: Record<Period, string> = {
  this_month: "Bulan ini",
  last_month: "Bulan lalu",
  this_year: "Tahun ini",
  all: "Semua tanggal",
  custom: "Custom",
};
export function periodRange(p: Period): [string, string] | null {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === "this_month") return [localIsoDate(new Date(y, m, 1)), localIsoDate(new Date(y, m + 1, 0))];
  if (p === "last_month") return [localIsoDate(new Date(y, m - 1, 1)), localIsoDate(new Date(y, m, 0))];
  if (p === "this_year") return [`${y}-01-01`, `${y}-12-31`];
  if (p === "all") return ["", ""];
  return null;
}

export const GROUP_LABEL: Record<FeeGroup, string> = {
  pm: "PM & Sales",
  maker: "Designer / Developer",
  lead_design: "Lead Designer",
  lead_development: "Lead Developer",
};
export const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
