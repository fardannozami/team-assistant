# Audit trail: what is logged, what is not, and the viewer (T-M10-12)

An exploration ahead of **T-M10-12 Audit log viewer**. It maps which actions write to `audit_logs`, which do not, what the table can and cannot answer, and the smallest viewer worth building.

**Status:** steps 1 and 2 of "Suggested order" are built. Step 1: the index (migration `0039`), `GET /audit-logs` (`apps/api/src/modules/audit`), and Settings → Log aktivitas (`apps/web/src/views/AuditView.vue`), with the per-record history as a "Riwayat" filter on each row. Step 2: `whatsapp.pair` / `start` / `stop` / `send` (recipient and text length, never the text), `fee.settings.update` (with the previous start date) and `fee.statement.download`. Failed sign-ins moved to step 4 (see below). Step 3: every row records its `source` and, for WhatsApp messages and AI tool calls, `actor_employee_id` (migration `0040`), set once where work enters (`apps/api/src/lib/audit-context.ts`) instead of at each `audit()` call. Step 4, manual runs: the P2 routes below log `standup.*`, `checkin.trigger` / `remind` / `close`, `holiday.notify`, `github.sync` and `figma.sync` through `auditByPerson()`, only when a person (not the scheduler) ran them. Failed sign-ins now go to the server log (pino `warn`: "Google sign-in failed" with reason, email and IP; "Sign-in link rejected"; "Rate limit reached"), now that T-M11-01 limits those routes; they stay out of `audit_logs` because they have no workspace. Still open: retention (with M11-03), and step 5.

## How logging works today

- One table, `audit_logs` (`packages/database/src/schema/security.ts`): `workspace_id` (null for global actions), `actor_id` → `users.id`, `action`, `resource`, `resource_id`, `metadata` jsonb, `created_at`.
- One writer, `audit(workspaceId, actorId, action, resource?, resourceId?, metadata?)` in `apps/api/src/modules/auth/index.ts`. Nothing reads the table: there is no endpoint, no UI, and no retention.
- The table has **no indexes** besides the primary key (migrations `0000`, `0003`). Every viewer query would scan it.
- About 80 calls across 20 files. Action names follow `<area>.<thing>.<verb>`, mostly consistently (see "Naming" below).

## Covered

| Area | Actions |
|---|---|
| Auth | `auth.login` (google, link), `auth.register`, `auth.invite_accepted` |
| Users | `user.update` (role etc.), `user.employee.link`, `user.invite`, `user.invite.revoke` |
| Employees | `employee.create`, `employee.update`, `employee.activate`, `employee.deactivate`, `employee.update_phone`, `employee.delete` |
| Teams | `team.create`, `team.update`, `team.delete`, `team.member.add`, `team.member.remove` |
| Schedules | `schedule.create`, `schedule.update`, `schedule.delete`, `schedule.trigger` |
| Calendar | `calendar.settings.update`, `calendar.exception.create`, `calendar.exception.delete`, `holiday.sync` (global) |
| Check-ins | `checkin.config` |
| Projects | `project.create`, `project.update`, `project.delete` |
| AI | `ai_settings.update` (logs `keyChanged`, not the key), `ai_settings.delete`, `ai_policy.update` |
| GitHub | `github.install`, `github.uninstall`, `github.uninstalled` (webhook), `github.repo.track` / `untrack`, `github.member.map` |
| Figma | `figma.connect`, `figma.disconnect`, `figma.file.track` / `untrack` / `remove`, `figma.account.map` |
| Fees | `fee.statement.send`, `fee.statement.finalize`, `fee.payout.undo` |
| Naya cards | `naya.instruct`, `naya.<review action>`, `naya.checklist.<status>`, `naya.pic`, `naya.next`, `naya.continue`, `naya.team_comment`, `naya.chat` |
| Naya admin | `naya.agent.save` / `delete`, `naya.token.create` / `revoke`, `naya.brand.*`, `naya.account.create`, `naya.account.role` |
| Naya videos | `naya.video.create` / `delete` / `settings.update`, `naya.video.<done/failed>`, `naya.video.<platform>.start` / `published` / `failed` |
| Naya jobs | `naya.job.create` / `update` / `retry` / `delete` / `import` / `settings.update`, `naya.job.<done/failed>` |
| Ops (MCP) | `ops.restart` (with token id and reason) |

Changes made through WhatsApp (admin add/phone flows) and through the AI agent's tools go through the same services, so they are audited too, with the linked user as actor.

Secrets are not logged: AI, video and token audits record "key changed" / names / scopes, never the values.

## Gaps

Ranked by what an Owner would want answered after an incident.

### P1: sensitive, not logged at all

| Route | Why it matters |
|---|---|
| `POST /whatsapp/pair`, `/start`, `/stop` (`whatsapp/index.ts`) | Pairing changes which phone number the bot speaks as; stopping silences every standup. Nobody can tell who did it. |
| `POST /whatsapp/send` | Sends arbitrary text to any JID as the company bot. The most abusable route in the API, and it leaves no trace. Log at least `jid` and text length (not the text). |
| `PUT /fees/settings` (`fees/service.ts` `saveFeeSettings`) | Changes the fee start date, which changes every statement. The service does not even take an `actorId`. |
| `POST /fees/statement/pdf` | Exports an employee's earnings. Downloads of personal financial data are usually expected in an audit trail. |
| Failed sign-ins (`auth/index.ts`) | Only successes are logged. A burst of failed Google / link redemptions is invisible. **Deferred to step 4:** a failed sign-in has no workspace, so the row would be global (invisible in the viewer), and anyone on the internet could write rows. It needs rate limiting first (T-M11-01/07), or should go to structured logs (T-M11-04) instead of `audit_logs`. |

### P2: operational actions run by hand

These are mostly called by the scheduler (`requireInternalOrRole`), where an audit row per run would be noise. Log them **only when a person triggers them** (actor present), so "who sent the extra standup blast at 14:00?" has an answer.

- `POST /standups/trigger`, `/reminders`, `/summary`, `/close`, `/checkout`
- `POST /checkins/trigger`, `/reminders`, `/close`
- `POST /holidays/notify`
- `POST /github/installations/:id/sync`, `POST /figma/sync`

### P3: fine to leave out

- Worker callbacks (`/naya/videos/claim`, `/:id/file`, `/naya/jobs/claim`, `/naya/discussions/:id/answer`, `/naya/notify`, `/naya/worker-alert`): the outcome is already logged (`naya.video.done`, `naya.job.failed`, …).
- `POST /auth/link` (creating a sign-in link): the redemption is logged as `auth.login`.
- `POST /ai/chat`: the mutating tools it calls are logged by the services.
- Webhooks: only the GitHub uninstall matters, and it is logged.

### Attribution gaps

- **No channel.** A row cannot tell the dashboard from WhatsApp, the AI agent, an MCP token, or the scheduler. `ops.restart` puts `tokenId` in metadata by hand; nothing else does. Suggest a `source` field (`web` | `whatsapp` | `ai` | `mcp` | `system`), either a column or a convention inside `metadata`.
- **Null actor is ambiguous.** `actor_id` is null both for system jobs and for a WhatsApp sender whose number has no linked web user (`sender.userId`, `employee.userId ?? null` in `ai/pending.ts`). Those changes look like the system made them. Record the employee id in metadata when the user is unknown.
- **`actor_id` has no `ON DELETE`.** Nothing deletes users today, but once something does, deleting a user who has audit rows will fail on the foreign key. Decide then: keep the rows and set null, or block user deletion. (Rows are already deleted with their workspace via `ON DELETE cascade`.)

### Naming

Mostly `<area>.<thing>.<verb>`. Outliers worth normalising before the viewer groups by prefix: `ai_settings.*` / `ai_policy.*` (vs `ai.settings.*`), `employee.update_phone`, `auth.invite_accepted`, `naya.team_comment`, `checkin.config` (no verb), and `holiday.sync` vs `calendar.*`. Renaming changes history, so the viewer should map labels instead of rewriting old rows.

## The viewer: smallest useful version

### API

`GET /audit-logs`, Owner and Admin only (same guard as `canManage` elsewhere; Manager and PM do not see it, since rows include role changes and fees).

Query: `from`, `to` (dates in the workspace timezone), `actor` (user id), `area` (action prefix, e.g. `employee`, `naya`, `fee`), `resource` + `resourceId`, `cursor`, `limit` (default 50, max 200).

Returns rows newest first, joined with `users` for the actor's name and email, plus `nextCursor` (keyset on `created_at, id`, not offset).

Always filter by `workspace_id = current workspace`. Global rows (`workspace_id` null, today only `holiday.sync`) are shown to Owners only, or not at all.

Index to add with it:

```sql
CREATE INDEX audit_logs_workspace_created_idx ON audit_logs (workspace_id, created_at DESC, id DESC);
```

A second one on `(workspace_id, resource, resource_id)` only once the per-record history below exists.

### Web

A **Settings → Log aktivitas** tab next to Pengguna (`apps/web/src/views/SettingsView.vue`), Owner/Admin only:

- A list: time, who, what (an Indonesian label per action, e.g. `employee.deactivate` → "menonaktifkan anggota"), target (name looked up from `resource_id` where cheap, otherwise the id).
- Filters: date range, person, area. Load more at the bottom.
- Row detail: the `metadata` as key/value pairs, not raw JSON.
- No export in the first version.
- Each row with a resource has a "Riwayat" button that filters the list to that `resource` + `resourceId`.

Later, the same "Riwayat" from the employee, schedule, or Naya card screens themselves.

### Retention

None today. Pair with T-M11-03: keep a year, then delete in the existing scheduler. Fees and role changes may need longer; that is a business decision.

## Suggested order

1. Index + `GET /audit-logs` + Settings tab (closes T-M10-12).
2. P1 gaps: WhatsApp pair/start/stop/send, fee settings, statement PDF. (Done.)
3. `source` and the member behind WhatsApp / AI changes. (Done, as columns: `source`, `actor_employee_id`.)
4. P2 manual triggers (done), failed sign-ins (with T-M11-07), retention (with T-M11-03).
5. Settle `actor_id` delete behaviour before any user-deletion feature lands.
