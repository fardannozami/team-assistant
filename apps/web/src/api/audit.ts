import { request } from "./client";

export interface AuditLogEntry {
  id: string;
  action: string;
  resource: string | null;
  resourceId: string | null;
  metadata: unknown;
  createdAt: string;
  /** Null on rows written before sources were recorded. */
  source: "web" | "whatsapp" | "ai" | "mcp" | "system" | null;
  /** Null for the system (scheduler, workers) and for WhatsApp senders without a dashboard account. */
  actor: { id: string; name: string | null; email: string } | null;
  /** The team member behind a WhatsApp message or AI tool call, also when they have no dashboard account. */
  employee: { id: string; name: string } | null;
}

export interface AuditLogFilters {
  /** YYYY-MM-DD in the workspace's timezone, inclusive. */
  from?: string;
  to?: string;
  actor?: string;
  source?: string;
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
