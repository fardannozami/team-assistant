import { request } from "./client";

export interface Employee {
  id: string;
  name: string;
  phone: string;
  teamId: string | null;
  teamName: string | null;
  roleId: string | null;
  roleName: string | null;
  shift: EmployeeShift;
  lead: EmployeeLead | null;
  isActive: boolean;
  userId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EmployeeShift = "day" | "night";
export type EmployeeLead = "design" | "development" | "developer" | "designer" | "pm_sales";

export interface EmployeeUpdate {
  name?: string;
  teamId?: string | null;
  roleId?: string | null;
  shift?: EmployeeShift;
  lead?: EmployeeLead | null;
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
}

export interface Role {
  id: string;
  name: string;
}

export type EmployeeFilter = "all" | true | false;

export interface EmployeeFilters {
  active?: boolean | null;
  teamId?: string | null;
  roleId?: string | null;
  search?: string | null;
}

export interface NewEmployee {
  name: string;
  phone: string;
  teamId?: string | null;
  roleId?: string | null;
  githubLogin?: string | null;
  shift?: EmployeeShift;
  lead?: EmployeeLead | null;
}

export const employeesApi = {
  list: (filters?: EmployeeFilters) => {
    const params = new URLSearchParams();
    if (filters?.search) params.set("search", filters.search);
    if (filters?.active !== undefined) params.set("active", String(filters.active));
    if (filters?.teamId) params.set("teamId", filters.teamId);
    if (filters?.roleId) params.set("roleId", filters.roleId);
    return request<{ employees: Employee[] }>(`/employees?${params.toString()}`).then(
      (r) => r.employees
    );
  },

  create: (input: NewEmployee) =>
    request<Employee>("/employees", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  setActive: (id: string, isActive: boolean) =>
    request<Employee>(`/employees/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    }),

  updatePhone: (id: string, phone: string) =>
    request<Employee>(`/employees/${id}/phone`, {
      method: "PATCH",
      body: JSON.stringify({ phone }),
    }),

  update: (id: string, input: EmployeeUpdate) =>
    request<Employee>(`/employees/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),

  remove: (id: string) =>
    request<{ deleted: boolean }>(`/employees/${id}`, { method: "DELETE" }),

  sendOnboarding: () =>
    request<OnboardingResult>("/employees/onboarding", { method: "POST" }),
};

export interface OnboardingResult {
  queued: number;
  groups: Record<"admin" | "manager" | "pm" | "employee", number>;
  /** Roughly how long the sending takes, one person every 5 s. */
  seconds: number;
}

export const teamsApi = {
  list: () => request<{ teams: Team[] }>("/teams").then((r) => r.teams),

  create: (name: string) =>
    request<Team>("/teams", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
};

export const rolesApi = {
  list: () =>
    request<{ roles: Role[] }>("/roles").then((r) => r.roles),
};
