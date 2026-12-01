import { request } from "./client";
import type { EmployeeLead } from "./employees";

export type ProjectType = "development" | "design";
export type ProjectStatus = "ongoing" | "completed" | "cancelled";
export type PaymentType = "fixed" | "hourly";
export type PaymentStatus = "pending" | "accepted" | "paid";
export type ProjectMemberRole = "pm_sales" | "designer" | "developer";

export interface ProjectMember {
  employeeId: string;
  employeeName: string;
  role: ProjectMemberRole;
  sharePercent: number;
  fee: number;
  /** When this member's bonus for the project was finalized; null while unpaid. */
  bonusPaidAt: string | null;
}

export interface Project {
  id: string;
  platform: string;
  name: string;
  type: ProjectType;
  startDate: string | null;
  endDate: string | null;
  status: ProjectStatus;
  paymentType: PaymentType;
  currency: string;
  feeReceived: number;
  platformFeePercent: number;
  totalFee: number | null;
  platformFee: number;
  splitBase: number;
  paymentStatus: PaymentStatus;
  notes: string | null;
  updatedAt: string;
  members: ProjectMember[];
  /** Lead bonuses already finalized for this project. */
  leadPaid: { employeeName: string; group: string; paidAt: string }[];
}

export interface ProjectInput {
  platform: string;
  name: string;
  type: ProjectType;
  startDate: string | null;
  endDate: string | null;
  status: ProjectStatus;
  paymentType: PaymentType;
  currency: string;
  feeReceived: number;
  platformFeePercent: number;
  totalFee: number | null;
  paymentStatus: PaymentStatus;
  notes: string | null;
  members: { employeeId: string; role: ProjectMemberRole; sharePercent: number }[];
}

export interface ProjectPerson {
  id: string;
  name: string;
  isActive: boolean;
  lead: EmployeeLead | null;
}

export const projectsApi = {
  list: () => request<{ projects: Project[] }>("/projects").then((r) => r.projects),
  people: () => request<{ people: ProjectPerson[] }>("/projects/people").then((r) => r.people),
  create: (input: ProjectInput) =>
    request<Project>("/projects", { method: "POST", body: JSON.stringify(input) }),
  update: (id: string, input: ProjectInput) =>
    request<Project>(`/projects/${id}`, { method: "PUT", body: JSON.stringify(input) }),
  remove: (id: string) => request<{ deleted: boolean }>(`/projects/${id}`, { method: "DELETE" }),
};
