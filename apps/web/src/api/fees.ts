import { request, requestBlob } from "./client";
import type { EmployeeLead } from "./employees";
import type { ProjectType } from "./projects";

export type FeeGroup = "pm" | "maker" | "lead_design" | "lead_development";

export interface FeeRow {
  projectId: string;
  platform: string;
  name: string;
  type: ProjectType;
  endDate: string;
  members: string[];
  total: number;
  carried: boolean;
  amounts: Partial<Record<FeeGroup, number>>;
  contributionPercent: number;
  fee: number;
}

export interface FeeGroupTotal {
  group: FeeGroup;
  base: number;
  eligible: boolean;
  tierPercent: number;
  percent: number;
  bonus: number;
}

export interface FeePerson {
  employee: { id: string; name: string; phone: string; lead: EmployeeLead | null; isActive: boolean };
  statement: { employeeId: string; rows: FeeRow[]; groups: FeeGroupTotal[]; total: number };
}

export interface FeeOverview {
  from: string;
  to: string;
  startDate: string | null;
  people: FeePerson[];
}

export interface FeePayout {
  id: string;
  employeeId: string;
  employeeName: string;
  group: FeeGroup;
  periodFrom: string;
  periodTo: string;
  base: number;
  percent: number;
  bonus: number;
  createdAt: string;
  projects: { name: string; amount: number }[];
}

export interface FeeStatementInput {
  from: string;
  to: string;
  employeeId: string;
  percents?: Partial<Record<FeeGroup, number>>;
}

export const feesApi = {
  overview: (from: string, to: string) =>
    request<FeeOverview>(`/fees?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  saveSettings: (startDate: string | null) =>
    request<{ startDate: string | null }>("/fees/settings", { method: "PUT", body: JSON.stringify({ startDate }) }),
  pdf: (input: FeeStatementInput) => requestBlob("/fees/statement/pdf", input),
  send: (input: FeeStatementInput) =>
    request<{ sent: boolean; phone: string }>("/fees/statement/send", { method: "POST", body: JSON.stringify(input) }),
  finalize: (input: FeeStatementInput) =>
    request<{ total: number }>("/fees/statement/finalize", { method: "POST", body: JSON.stringify(input) }),
  payouts: (employeeId?: string) =>
    request<{ payouts: FeePayout[] }>(`/fees/payouts${employeeId ? `?employeeId=${employeeId}` : ""}`).then((r) => r.payouts),
  undoPayout: (id: string) => request<{ deleted: boolean }>(`/fees/payouts/${id}`, { method: "DELETE" }),
};
