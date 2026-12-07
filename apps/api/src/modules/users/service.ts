import { createHash, randomBytes } from "node:crypto";
import { createDbClient, employees, roles, users, workspaceInvites, workspaces } from "@repo/database";
import { and, asc, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type { InviteUserInput, UpdateWebUserInput } from "@repo/shared";
import { HttpError } from "../../lib/http-error.js";

// No imports from ../auth: the auth module calls acceptPendingInvite.
const db = createDbClient(
  process.env.DATABASE_URL ??
    "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function roleId(name: string) {
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, name)).limit(1);
  if (!role) throw new HttpError(400, `Role ${name} not found`);
  return role.id;
}

function pending() {
  return and(isNull(workspaceInvites.acceptedAt), isNull(workspaceInvites.revokedAt), gt(workspaceInvites.expiresAt, new Date()));
}

async function userByEmail(email: string) {
  const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.toLowerCase()}`).limit(1);
  return user ?? null;
}

// ---- Invites ----

/**
 * Creates an invite and returns its one-time link token (only its hash is
 * stored). Re-inviting an email replaces its pending invite.
 */
export async function createInvite(
  workspaceId: string,
  input: InviteUserInput,
  actorId: string | null,
) {
  const existing = await userByEmail(input.email);
  if (existing) {
    throw new HttpError(
      409,
      existing.workspaceId === workspaceId
        ? "Email ini sudah menjadi pengguna workspace ini."
        // Same answer as any unusable email: naming another workspace would let an Owner probe who uses the app.
        : "Email ini tidak bisa diundang. Gunakan email lain.",
    );
  }

  const token = randomBytes(24).toString("base64url");
  const role = await roleId(input.role);
  const invite = await db.transaction(async (tx) => {
    await tx
      .update(workspaceInvites)
      .set({ revokedAt: new Date() })
      .where(and(eq(workspaceInvites.workspaceId, workspaceId), eq(workspaceInvites.email, input.email), pending()));
    const [created] = await tx
      .insert(workspaceInvites)
      .values({
        workspaceId,
        email: input.email,
        roleId: role,
        tokenHash: hashToken(token),
        invitedBy: actorId,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      })
      .returning();
    return created!;
  });
  return { invite: { id: invite.id, email: invite.email, role: input.role, expiresAt: invite.expiresAt }, token };
}

export async function listInvites(workspaceId: string) {
  return db
    .select({
      id: workspaceInvites.id,
      email: workspaceInvites.email,
      role: roles.name,
      invitedBy: users.name,
      expiresAt: workspaceInvites.expiresAt,
      createdAt: workspaceInvites.createdAt,
    })
    .from(workspaceInvites)
    .innerJoin(roles, eq(workspaceInvites.roleId, roles.id))
    .leftJoin(users, eq(workspaceInvites.invitedBy, users.id))
    .where(and(eq(workspaceInvites.workspaceId, workspaceId), pending()))
    .orderBy(desc(workspaceInvites.createdAt));
}

export async function revokeInvite(workspaceId: string, id: string) {
  const [row] = await db
    .update(workspaceInvites)
    .set({ revokedAt: new Date() })
    .where(and(eq(workspaceInvites.id, id), eq(workspaceInvites.workspaceId, workspaceId), pending()))
    .returning();
  if (!row) throw new HttpError(404, "Undangan tidak ditemukan atau sudah tidak berlaku");
  return row;
}

/** Public landing-page info for an invite link; null when invalid or used. */
export async function getInviteInfo(token: string) {
  const [row] = await db
    .select({ email: workspaceInvites.email, role: roles.name, workspaceName: workspaces.name, expiresAt: workspaceInvites.expiresAt })
    .from(workspaceInvites)
    .innerJoin(roles, eq(workspaceInvites.roleId, roles.id))
    .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
    .where(and(eq(workspaceInvites.tokenHash, hashToken(token)), pending(), eq(workspaces.isActive, true)))
    .limit(1);
  return row ?? null;
}

/**
 * Called on Google sign-in for an email with no account: joins the workspace
 * of its newest pending invite. Returns the new user, or null without one.
 */
export async function acceptPendingInvite(email: string, name: string) {
  const [invite] = await db
    .select()
    .from(workspaceInvites)
    .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
    .where(and(eq(workspaceInvites.email, email.toLowerCase()), pending(), eq(workspaces.isActive, true)))
    .orderBy(desc(workspaceInvites.createdAt))
    .limit(1);
  if (!invite) return null;
  const row = invite.workspace_invites;

  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(workspaceInvites)
      .set({ acceptedAt: new Date() })
      .where(and(eq(workspaceInvites.id, row.id), isNull(workspaceInvites.acceptedAt), isNull(workspaceInvites.revokedAt)))
      .returning({ id: workspaceInvites.id });
    if (!claimed) return null;
    const [user] = await tx
      .insert(users)
      .values({ workspaceId: row.workspaceId, email: email.toLowerCase(), name, roleId: row.roleId })
      .returning();
    return user ?? null;
  });
}

// ---- Web users ----

/** Accounts made from a WhatsApp number (see naya/accounts.ts) carry a placeholder email under this domain. */
const WHATSAPP_EMAIL = "@naya.invalid";

export async function listWebUsers(workspaceId: string) {
  const [workspace] = await db.select({ ownerUserId: workspaces.ownerUserId }).from(workspaces).where(eq(workspaces.id, workspaceId));
  const rows = await db
    .select({
      id: users.id, name: users.name, email: users.email, role: roles.name, isActive: users.isActive, createdAt: users.createdAt,
      employeeId: employees.id, employeeName: employees.name, employeePhone: employees.phone,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(employees, and(eq(employees.userId, users.id), eq(employees.workspaceId, workspaceId)))
    .where(eq(users.workspaceId, workspaceId))
    .orderBy(users.createdAt);
  // A user is linked to at most one member; should two point at it, the list still shows the account once.
  const seen = new Set<string>();
  return rows
    .filter((r) => !seen.has(r.id) && seen.add(r.id))
    .map((r) => ({ ...r, isOwner: r.id === workspace?.ownerUserId || r.role === "Owner", viaWhatsApp: r.email.endsWith(WHATSAPP_EMAIL) }));
}

/** Active team members, to pick the one a dashboard account belongs to. */
export async function listLinkableMembers(workspaceId: string) {
  return db
    .select({ id: employees.id, name: employees.name, phone: employees.phone, lead: employees.lead, userId: employees.userId })
    .from(employees)
    .where(and(eq(employees.workspaceId, workspaceId), eq(employees.isActive, true)))
    .orderBy(asc(employees.name));
}

/**
 * Links a dashboard account to the team member (WhatsApp number) it belongs to, so a WhatsApp link
 * ("NAYA", "JOB", a handover) signs that person into this same account. The member's former
 * WhatsApp-made account, if any, is turned off: one person, one account. An Admin may link only their
 * own account and those below Admin; the Owner may link any.
 */
export async function linkUserEmployee(
  workspaceId: string,
  id: string,
  employeeId: string | null,
  actor: { id: string | null; role: string | null },
) {
  const target = (await listWebUsers(workspaceId)).find((u) => u.id === id);
  if (!target) throw new HttpError(404, "Pengguna tidak ditemukan");
  if (target.viaWhatsApp) throw new HttpError(400, "Akun ini dibuat dari WhatsApp dan sudah terhubung ke anggotanya.");
  if (actor.role !== "Owner" && id !== actor.id && (target.isOwner || target.role === "Admin")) {
    throw new HttpError(403, "Hanya Owner yang bisa menghubungkan akun Owner atau Admin lain.");
  }
  let replaced = null as string | null;
  await db.transaction(async (tx) => {
    // Whatever member pointed at this account lets go of it first.
    await tx.update(employees).set({ userId: null, updatedAt: new Date() }).where(and(eq(employees.workspaceId, workspaceId), eq(employees.userId, id)));
    if (!employeeId) return;
    const [member] = await tx.select({ userId: employees.userId }).from(employees).where(and(eq(employees.id, employeeId), eq(employees.workspaceId, workspaceId))).limit(1);
    if (!member) throw new HttpError(404, "Anggota tidak ditemukan");
    await tx.update(employees).set({ userId: id, updatedAt: new Date() }).where(eq(employees.id, employeeId));
    if (member.userId && member.userId !== id) {
      const [former] = await tx
        .update(users)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(users.id, member.userId), eq(users.workspaceId, workspaceId), sql`${users.email} like ${`%${WHATSAPP_EMAIL}`}`, ne(users.id, id)))
        .returning({ id: users.id });
      replaced = former?.id ?? null;
    }
  });
  return { user: (await listWebUsers(workspaceId)).find((u) => u.id === id)!, replaced };
}

/** Role/active changes for invited users; the Owner and oneself are off limits. */
export async function updateWebUser(
  workspaceId: string,
  id: string,
  input: UpdateWebUserInput,
  actorId: string | null,
) {
  if (id === actorId) throw new HttpError(400, "Anda tidak bisa mengubah akun Anda sendiri.");
  const target = (await listWebUsers(workspaceId)).find((u) => u.id === id);
  if (!target) throw new HttpError(404, "Pengguna tidak ditemukan");
  if (target.isOwner) throw new HttpError(403, "Owner workspace tidak bisa diubah.");

  const changes: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (input.role) changes.roleId = await roleId(input.role);
  if (input.isActive !== undefined) changes.isActive = input.isActive;
  await db.update(users).set(changes).where(and(eq(users.id, id), eq(users.workspaceId, workspaceId)));
  return (await listWebUsers(workspaceId)).find((u) => u.id === id)!;
}
