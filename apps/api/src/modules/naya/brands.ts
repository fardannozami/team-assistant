import { Hono, type Context } from "hono";
import { nayaBrandCompleteness, nayaBrandGaps, nayaBrandPrompt, nayaBrandSchema, nayaSees, type NayaBrandInput } from "@repo/shared";
import { createDbClient, nayaBrands, users } from "@repo/database";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";

// Brand Bible: the brands the AI team writes and designs for. Owner, Admin and PM keep them (a PM
// sets up the brands of their clients); Manager reads them. Everyone who sees them picks one when they
// instruct Naya. The workers (claude-worker, video-worker) fetch a
// brand's prompt with the internal token and put it in Claude's prompt.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const UUID = /^[0-9a-f-]{36}$/i;
const MAX_BRANDS = 50;

export const brandsApi = new Hono();

const canRead = async (c: Context, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), "brands")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};
const readers = [requireRole(), canRead] as const;
const EDITORS = ["Owner", "Admin", "PM"];
const editors = requireRole(...EDITORS);

type Row = typeof nayaBrands.$inferSelect;

/** The stored row as the full brand: name and default flag in columns, the rest in `bible`. */
export function brandOf(row: Pick<Row, "id" | "name" | "isDefault" | "bible">) {
  const bible = nayaBrandSchema.parse({ ...(row.bible as object), name: row.name, isDefault: row.isDefault });
  return { ...bible, id: row.id };
}

function brandId(c: Context): string {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw new HttpError(404, "Brand tidak ditemukan.");
  return id;
}

/** A brand of this workspace, or null. */
export async function findBrand(workspaceId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select().from(nayaBrands).where(and(eq(nayaBrands.workspaceId, workspaceId), eq(nayaBrands.id, id))).limit(1);
  return row ? brandOf(row) : null;
}

async function mustFind(workspaceId: string, id: string) {
  const brand = await findBrand(workspaceId, id);
  if (!brand) throw new HttpError(404, "Brand tidak ditemukan.");
  return brand;
}

function summary(brand: ReturnType<typeof brandOf>, row?: { updatedAt: Date; updatedBy: string | null }) {
  return { ...brand, completeness: nayaBrandCompleteness(brand), gaps: nayaBrandGaps(brand), updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
}

async function save(workspaceId: string, actorId: string | null, input: NayaBrandInput, id?: string) {
  const { name, isDefault, ...bible } = input;
  return db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: nayaBrands.id })
      .from(nayaBrands)
      .where(and(eq(nayaBrands.workspaceId, workspaceId), eq(nayaBrands.name, name), ...(id ? [ne(nayaBrands.id, id)] : [])))
      .limit(1);
    if (clash) throw new HttpError(409, `Brand "${name}" sudah ada.`);
    // One default per workspace: the brand an instruction starts with.
    if (isDefault) await tx.update(nayaBrands).set({ isDefault: false }).where(eq(nayaBrands.workspaceId, workspaceId));
    const values = { name, bible, isDefault, updatedBy: actorId, updatedAt: new Date() };
    if (id) {
      const [row] = await tx.update(nayaBrands).set(values).where(and(eq(nayaBrands.workspaceId, workspaceId), eq(nayaBrands.id, id))).returning();
      if (!row) throw new HttpError(404, "Brand tidak ditemukan.");
      return row;
    }
    const [total] = await tx.select({ count: sql<number>`count(*)::int` }).from(nayaBrands).where(eq(nayaBrands.workspaceId, workspaceId));
    if ((total?.count ?? 0) >= MAX_BRANDS) throw new HttpError(409, `Maksimal ${MAX_BRANDS} brand per workspace.`);
    const [row] = await tx.insert(nayaBrands).values({ workspaceId, createdBy: actorId, ...values }).returning();
    return row!;
  });
}

brandsApi.get("/", ...readers, async (c) => {
  const rows = await db
    .select({ brand: nayaBrands, updatedBy: users.name })
    .from(nayaBrands)
    .leftJoin(users, eq(users.id, nayaBrands.updatedBy))
    .where(eq(nayaBrands.workspaceId, getWorkspaceId(c)))
    .orderBy(asc(nayaBrands.name));
  const brands = rows.map(({ brand, updatedBy }) => summary(brandOf(brand), { updatedAt: brand.updatedAt, updatedBy }));
  return c.json({ brands: brands.sort((a, b) => Number(b.isDefault) - Number(a.isDefault)), canEdit: EDITORS.includes(getActorRole(c) ?? "") });
});

brandsApi.post("/", editors, async (c) => {
  const input = parseWith(nayaBrandSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const row = await save(workspaceId, getActorId(c), input);
  await audit(workspaceId, getActorId(c), "naya.brand.create", "naya_brand", row.id, { name: input.name });
  return c.json(summary(brandOf(row), row), 201);
});

brandsApi.put("/:id", editors, async (c) => {
  const id = brandId(c);
  const input = parseWith(nayaBrandSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const row = await save(workspaceId, getActorId(c), input, id);
  await audit(workspaceId, getActorId(c), "naya.brand.update", "naya_brand", id, { name: input.name });
  return c.json(summary(brandOf(row), row));
});

brandsApi.delete("/:id", editors, async (c) => {
  const id = brandId(c);
  const workspaceId = getWorkspaceId(c);
  const brand = await mustFind(workspaceId, id);
  await db.delete(nayaBrands).where(and(eq(nayaBrands.workspaceId, workspaceId), eq(nayaBrands.id, id)));
  await audit(workspaceId, getActorId(c), "naya.brand.delete", "naya_brand", id, { name: brand.name });
  return c.json({ ok: true });
});

/**
 * The brand's bible as the agents read it: for the page's preview, and for the workers (internal
 * token), which put it in Claude's prompt for a task or content that names the brand.
 */
brandsApi.get("/:id/prompt", requireInternalOrRole(), async (c) => {
  const role = getActorRole(c);
  if (role !== "internal" && !nayaSees(role, "brands")) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  const brand = await mustFind(getWorkspaceId(c), brandId(c));
  return c.json({ id: brand.id, name: brand.name, prompt: nayaBrandPrompt(brand) });
});
