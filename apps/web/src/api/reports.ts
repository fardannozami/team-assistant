import { request } from "./client";

export interface StandupSession {
  sessionId: string;
  status: string;
  /** Afternoon checkout; null until it is sent. */
  checkoutStatus: string | null;
  employeeId: string;
  employeeName: string;
  employeePhone: string;
  teamName: string | null;
  standupId: string | null;
  answers: Record<string, string>;
  githubSince: string;
  github: StandupGithubActivity | null;
}

export interface StandupGithubActivity {
  summary: string;
  shown: { type: string; title: string | null; url: string | null; repository: string | null; occurredAt: string }[];
  more: number;
}

export interface DailyReportGithub {
  id: string;
  name: string;
  counts: Record<string, number>;
  summary: string;
  recentCommits: { hash: string | null; title: string | null; url: string | null; repository: string | null; occurredAt: string }[];
}

export interface DailyReportSubmission {
  id: string;
  name: string;
  answers: Record<string, string>;
}

export interface DailyReportBlocker {
  name: string;
  blocker: string;
}

export interface DailyReport {
  date: string;
  total: number;
  submittedCount: number;
  notSubmittedCount: number;
  submitted: DailyReportSubmission[];
  notSubmitted: string[];
  blockers: DailyReportBlocker[];
  githubSince: string;
  github: DailyReportGithub[];
  text: string;
}

export interface WeeklyReportDay {
  date: string;
  submitted: number;
  total: number;
}

export interface WeeklyReportBlocker {
  blocker: string;
  count: number;
}

export interface WeeklyReport {
  start: string;
  end: string;
  days: WeeklyReportDay[];
  repeatedBlockers: WeeklyReportBlocker[];
  text: string;
}

export const standupsApi = {
  list: (date: string) =>
    request<{ date: string; standups: StandupSession[] }>(
      `/standups?date=${encodeURIComponent(date)}`
    ),
};

export const reportsApi = {
  daily: (date?: string) =>
    request<DailyReport>(
    `/reports/daily${date ? `?date=${encodeURIComponent(date)}` : ""}`
  ),

  weekly: () => request<WeeklyReport>("/reports/weekly"),
};
