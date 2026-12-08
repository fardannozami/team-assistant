import { request } from "./client";

export interface AuditLogEntry {
  id: string;
  action: string;
  resource: string | null;
  resourceId: string | null;
  metadata: unknown;
  createdAt: string;
  /** Null for the system (scheduler, workers) and for WhatsApp senders without a dashboard account. */
  actor: { id: string; name: string | null; email: string } | null;
}

export interface AuditLogFilters {
  /** YYYY-MM-DD in the workspace's timezone, inclusive. */
  from?: string;
  to?: string;
  actor?: string;
  area?: string;
  resource?: string;
  resourceId?: string;
  cursor?: string;
  limit?: number;
}

export const auditApi = {
  list: (filters: AuditLogFilters = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== "") params.set(key, String(value));
    }
    return request<{ entries: AuditLogEntry[]; nextCursor: string | null }>(`/audit-logs?${params.toString()}`);
  },
};
