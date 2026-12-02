import type { EmployeeLead, EmployeeShift } from "../../api";

export const LEAD_LABEL: Record<EmployeeLead, string> = { design: "Lead Design", development: "Lead Development", developer: "Developer", designer: "Designer", pm_sales: "PM & Sales" };

export const SHIFT_LABEL: Record<EmployeeShift, string> = { day: "Siang", night: "Malam" };
export const SHIFT_HINT: Record<EmployeeShift, string> = {
  day: "Standup pagi sesuai jadwal (default 09:00), checkout 17:00.",
  night: "Standup 19:00, checkout 07:00 keesokan paginya.",
};

// Sentinel select value: create a team from draft.newTeamName on save.
export const NEW_TEAM = "__new__";

export type EmployeeDraft = {
  name: string;
  teamId: string | null;
  roleId: string | null;
  admin: boolean;
  shift: EmployeeShift;
  lead: EmployeeLead | null;
  newTeamName: string;
};

export const isAdminRole = (name: string | null) => name === "Owner" || name === "Admin";

export function roleBadgeUtils(name: string | null) {
  if (!name) return "bg-text-muted/10 text-text-dim border border-border";
  const n = name.toLowerCase();
  if (n.includes("owner")) return "bg-accent/8 text-accent border-accent/20";
  if (n.includes("admin")) return "bg-danger/8 text-danger border-danger/20";
  return "bg-success/8 text-success border-success/20";
}
