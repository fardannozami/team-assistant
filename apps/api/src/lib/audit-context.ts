import { AsyncLocalStorage } from "node:async_hooks";
import type { AuditSource } from "@repo/shared";

/**
 * Where the work in progress came from, for audit rows. Set where requests
 * enter (auth middleware, an incoming WhatsApp message, an AI tool call) so the
 * ~80 audit() calls need not pass it along. Work outside any entry point (the
 * scheduler, startup) counts as "system".
 */
export type AuditContext = {
  source: AuditSource;
  /** The team member behind a WhatsApp message or an AI tool call, also when they have no dashboard account. */
  employeeId?: string | null;
};

const storage = new AsyncLocalStorage<AuditContext>();

export function withAuditContext<T>(context: AuditContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function auditContext(): AuditContext | undefined {
  return storage.getStore();
}
