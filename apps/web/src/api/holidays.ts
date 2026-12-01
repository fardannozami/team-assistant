import { request } from "./client";

export interface Holiday {
  id: string;
  date: string;
  name: string;
  type: string;
  source: string;
}

export interface CalendarSettings {
  id: string;
  country: string;
  timezone: string;
  skipWeekends: boolean;
  skipNationalHolidays: boolean;
  skipJointHolidays: boolean;
  config: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarException {
  id: string;
  date: string;
  reason: string | null;
  skip: boolean;
  createdAt: string;
  updatedAt: string;
}

export const holidaysApi = {
  getSettings: () => request<CalendarSettings>("/holidays/settings"),

  updateSettings: (patch: {
    country?: string;
    timezone?: string;
    skipWeekends?: boolean;
    skipNationalHolidays?: boolean;
    skipJointHolidays?: boolean;
  }) =>
    request<CalendarSettings>("/holidays/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  list: (year?: number) => {
    const params = new URLSearchParams();
    if (year) params.set("year", String(year));
    return request<{ holidays: Holiday[] }>(
      `/holidays${params.toString() ? `?${params.toString()}` : ""}`
    ).then((r) => r.holidays);
  },

  upcoming: (limit?: number) => {
    const params = new URLSearchParams();
    if (limit) params.set("limit", String(limit));
    return request<{ holidays: Holiday[] }>(
      `/holidays/upcoming${params.toString() ? `?${params.toString()}` : ""}`
    ).then((r) => r.holidays);
  },

  sync: (year?: number) =>
    request<{ year: number; synced: number; holidays: Holiday[] }>(
      "/holidays/sync",
      { method: "POST", body: JSON.stringify({ year }) }
    ),

  checkDate: (date: string) =>
    request<{ excluded: boolean; reason?: string }>(
      `/holidays/check?date=${encodeURIComponent(date)}`
    ),

  listExceptions: () =>
    request<{ exceptions: CalendarException[] }>("/holidays/exceptions").then(
      (r) => r.exceptions
    ),

  createException: (input: {
    date: string;
    reason?: string | null;
    skip?: boolean;
  }) =>
    request<CalendarException>("/holidays/exceptions", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  deleteException: (id: string) =>
    request<{ deleted: boolean }>(`/holidays/exceptions/${id}`, {
      method: "DELETE",
    }),
};
