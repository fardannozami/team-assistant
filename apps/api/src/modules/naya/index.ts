import { Hono, type Context } from "hono";
import {
  createApiTokenSchema,
  nayaAgentSchema,
  nayaBrandIdIn,
  nayaCan,
  nayaChatSchema,
  nayaChecklistDecisionSchema,
  nayaContinueSchema,
  nayaGroupOf,
  nayaInstructionSchema,
  nayaNextSchema,
  nayaPicSchema,
  nayaReviewSchema,
  nayaSees,
  nayaWorkerAlertSchema,
  OWNER_ONLY_SCOPES,
  type NayaAction,
  type NayaView,
} from "@repo/shared";
import { createDbClient, nayaTeamComments, users } from "@repo/database";
import { and, asc, eq } from "drizzle-orm";
import { audit, requireInternalOrRole, requireRole } from "../auth/index.js";
import { createApiToken, listApiTokens, revokeApiToken } from "../auth/tokens.js";
import { parseWith } from "../../lib/validate.js";
import { HttpError } from "../../lib/http-error.js";
import { getActorId, getActorRole, getWorkspaceId } from "../../lib/tenant.js";
import { isOperatorWorkspace } from "../../lib/operator.js";
import { bridge, hermesConfigured, type Actor } from "./bridge.js";
import { chatKey, deleteNayaAgent, listNayaAgents, nayaPermissions, saveNayaAgent } from "./agents.js";
import { proxyChat } from "./chat.js";
import { teamToday, withOwnTasks } from "./team.js";
import { listWorkspaceRepos } from "../github/repos.js";
import { boardOf, cardSummaries, continueCard, decideItem, getChecklist, inbox, reopenForReview, setCardPic, setItemPic, setNext, visibleCards } from "./checklist.js";
import { employeeOf, leadOf, listMembers, poolOf } from "./members.js";
import { notifyCreators, notifyHandoffs, notifyWorkerDown } from "./notify.js";
import { videosApi } from "./videos.js";
import { ideasApi } from "./ideas.js";
import { jobsApi } from "./jobs.js";
import { radarApi } from "./radar.js";
import { brandsApi, findBrand } from "./brands.js";
import { createInstruction } from "./instruct.js";
import { discussionsApi } from "./discussions.js";
import { mediaApi } from "./media.js";
import { CONTENT_TYPES, deliverableMarkdown, EXPORT_FORMATS, fileName, markdownTables, spreadsheet, wordDocument, wordHtml, type ExportFormat } from "./export.js";
import { deckOf, presentation, themeOf, withoutDeck } from "./deck.js";
import { archiveCard, archivedCards, archivedCounts, deleteCard, unarchiveCard } from "./archive.js";

// Naya (naya.digdaya.co): the AI team's office. Reads and Kanban writes go to hermes-bridge,
// chat to Hermes' API server; roles come from daily and every write is in audit_logs.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

export const nayaApi = new Hono();

const anyone = requireRole();
const canManage = requireRole("Owner", "Admin");
/** How long an agent replying in Naya's chat shows as in the meeting room. */
const CHAT_PRESENCE_MS = 90_000;

async function actorOf(c: Context): Promise<Actor & { email: string }> {
  const id = getActorId(c)!;
  const [row] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, id)).limit(1);
  if (!row) throw new HttpError(401, "Unauthorized");
  return { id, name: row.name, email: row.email, role: getActorRole(c) };
}

function allow(c: Context, action: NayaAction) {
  if (!nayaCan(getActorRole(c), action)) throw new HttpError(403, "Peran Anda tidak diizinkan melakukan ini.");
}

const fresh = (c: Context) => c.req.query("fresh") === "1";

/**
 * Hermes (its Kanban, agents and chat) is one team for the whole server, so only the operator
 * workspace reaches it; another workspace would otherwise see and act on the operator's cards.
 */
const hermesOnly = async (c: Context<any, string>, next: () => Promise<void>) => {
  if (!isOperatorWorkspace(getWorkspaceId(c))) throw new HttpError(403, "Tim AI di server ini hanya untuk workspace pengelolanya.");
  await next();
};
const team = [anyone, hermesOnly] as const;

/** A page only some roles see (Agents, Kalender, Pemakaian): the API refuses it to the others too. */
const sees = (view: NayaView) => async (c: Context<any, string>, next: () => Promise<void>) => {
  if (!nayaSees(getActorRole(c), view)) throw new HttpError(403, "Halaman ini tidak tersedia untuk peran Anda.");
  await next();
};

/**
 * Without the "allTasks" view a person sees only their own cards: null means everything,
 * otherwise the "<board>:<task id>" keys they may open.
 */
async function ownCards(c: Context): Promise<Set<string> | null> {
  if (nayaSees(getActorRole(c), "allTasks")) return null;
  const employeeId = await employeeOf(getWorkspaceId(c), getActorId(c)!);
  const [pool, lead] = await Promise.all([poolOf(getWorkspaceId(c), employeeId), leadOf(getWorkspaceId(c), employeeId)]);
  return visibleCards(getWorkspaceId(c), employeeId, pool, lead);
}

/** 404 (not 403) for a card someone may not see, so its existence is not given away either. */
async function assertSeesCard(c: Context, id: string, board: string | undefined) {
  const own = await ownCards(c);
  if (own && !own.has(`${boardOf(board)}:${id}`)) throw new HttpError(404, "Task tidak dikenal.");
}

const ownCard = [anyone, hermesOnly, async (c: Context<any, string>, next: () => Promise<void>) => {
  await assertSeesCard(c, c.req.param("id")!, c.req.query("board") || undefined);
  await next();
}] as const;

/* ---------- Who am I, and what may I do ---------- */

nayaApi.get("/me", anyone, async (c) => {
  const actor = await actorOf(c);
  const agents = await listNayaAgents(getWorkspaceId(c));
  // Linked to an employee record, the person is a team member who can be a card's PIC.
  const employeeId = await employeeOf(getWorkspaceId(c), actor.id);
  // A lead (design or development) decides who on their team continues the cards headed their way.
  const lead = await leadOf(getWorkspaceId(c), employeeId);
  return c.json({ user: { ...actor, employeeId, lead }, can: nayaPermissions(actor.role, agents), agents, hermes: hermesConfigured() && isOperatorWorkspace(getWorkspaceId(c)) });
});

/* ---------- Reads from Hermes ---------- */

nayaApi.get("/runtime", ...team, sees("agents"), async (c) => c.json(await bridge.runtime(fresh(c))));
nayaApi.get("/office", ...team, async (c) => c.json(await bridge.office(fresh(c))));
nayaApi.get("/tasks", ...team, async (c) => {
  const board = (await bridge.tasks(fresh(c))) as {
    tasks?: { availability: string; data: { id?: string; board?: string }[] };
    boards?: { slug?: string; archived?: number }[];
  };
  const own = await ownCards(c);
  if (!own || !board.tasks || board.tasks.availability !== "available") return c.json(board);
  // Arsip's counter counts only the archived cards this person may open.
  const archived = board.boards?.length ? await archivedCounts(getWorkspaceId(c), own) : null;
  return c.json({
    ...board,
    ...(archived && { boards: board.boards!.map((item) => ({ ...item, archived: archived.get(boardOf(item.slug)) ?? 0 })) }),
    tasks: { ...board.tasks, data: board.tasks.data.filter((task) => task.id && own.has(`${boardOf(task.board)}:${task.id}`)) },
  });
});
// The Arsip column, loaded when it is opened; before /tasks/:id, which would take "archived" as an id.
nayaApi.get("/tasks/archived", ...team, async (c) => {
  const limit = Number(c.req.query("limit")) || undefined;
  return c.json(await archivedCards(getWorkspaceId(c), await ownCards(c), c.req.query("board") || undefined, limit));
});
nayaApi.get("/tasks/:id", ...ownCard, async (c) => c.json(await bridge.task(c.req.param("id"), c.req.query("board") || undefined)));
nayaApi.get("/tasks/:id/attachments", ...ownCard, async (c) => c.json(await bridge.attachments(c.req.param("id"), c.req.query("board") || undefined)));
nayaApi.get("/tasks/:id/attachments/:attachment", ...ownCard, async (c) => {
  const file = await bridge.attachment(c.req.param("id"), c.req.param("attachment"), c.req.query("board") || undefined);
  return new Response(file.body, {
    headers: {
      "content-type": file.headers.get("content-type") ?? "application/octet-stream",
      "content-disposition": file.headers.get("content-disposition") ?? "attachment",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
});
/** The brand a card was made for (its "[brand:<id>]" line), for the colours of its slides. */
async function cardBrand(workspaceId: string, id: string, board: string | undefined) {
  const detail = (await bridge.task(id, board).catch(() => null)) as { task?: { availability?: string; data?: { body?: string } | null } } | null;
  const brandId = nayaBrandIdIn(detail?.task?.data?.body);
  return brandId ? findBrand(workspaceId, brandId) : null;
}

// The agent's result as a file (Word, Excel, CSV, PowerPoint); without ?format, what can be downloaded.
nayaApi.get("/tasks/:id/export", ...ownCard, async (c) => {
  const id = c.req.param("id");
  const board = c.req.query("board") || undefined;
  const format = c.req.query("format");
  const deliverable = await bridge.deliverable(id, board);
  const full = deliverableMarkdown(deliverable.body);
  // The deck's JSON is for slides only; Word and Excel get the readable part.
  const markdown = withoutDeck(full);
  const tables = markdownTables(markdown);
  const slides = deckOf(full, deliverable.title);
  if (!format) return c.json({ title: deliverable.title, author: deliverable.author, createdAt: deliverable.createdAt ?? null, tables: tables.length, slides: slides?.deck.slides.length ?? 0, deckSource: slides?.source ?? null });
  if (!(EXPORT_FORMATS as readonly string[]).includes(format)) throw new HttpError(400, "Format tidak dikenal.");
  const kind = format as ExportFormat;
  let file: Buffer;
  if (kind === "docx") file = await wordDocument(deliverable.title, markdown);
  else if (kind === "doc") file = wordHtml(deliverable.title, markdown);
  else if (kind === "pptx") {
    if (!slides) throw new HttpError(409, "Hasil ini belum berbentuk slide. Minta revisi lewat Feedback: \"jadikan pitch deck\".");
    file = await presentation(slides.deck, themeOf(await cardBrand(getWorkspaceId(c), id, board)));
  } else if (!tables.length) throw new HttpError(409, "Hasil ini tidak punya tabel untuk dijadikan Excel atau CSV.");
  else file = spreadsheet(tables, kind);
  const name = fileName(deliverable.title, kind);
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": CONTENT_TYPES[kind],
      "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
});
nayaApi.get("/usage", ...team, sees("usage"), async (c) => c.json(await bridge.usage(Number(c.req.query("days")) || 7)));
nayaApi.get("/calendar", ...team, sees("calendar"), async (c) => c.json(await bridge.calendar()));
nayaApi.get("/dashboard", ...team, async (c) => c.json(await bridge.dashboard(fresh(c))));
nayaApi.get("/activity", ...team, async (c) => c.json(await bridge.activity(fresh(c))));
nayaApi.get("/channels", ...team, async (c) => c.json(await bridge.channels(fresh(c))));

/* ---------- The human team: avatars follow today's standup ---------- */

nayaApi.get("/team", anyone, async (c) => {
  const team = await teamToday(getWorkspaceId(c));
  if (nayaSees(getActorRole(c), "allTasks")) return c.json(team);
  return c.json({ ...team, members: withOwnTasks(team.members, await employeeOf(getWorkspaceId(c), getActorId(c)!)) });
});

/* ---------- Instructions and reviews on the Hermes Kanban ---------- */

nayaApi.post("/tasks", ...team, async (c) => {
  allow(c, "instruct");
  const input = parseWith(nayaInstructionSchema, await c.req.json());
  return c.json(await createInstruction(getWorkspaceId(c), input, await actorOf(c)), 201);
});

// Approving and asking for changes go through the checklist (below), so a card only completes
// once every item is Selesai. Rejecting the whole card and retrying stay card-wide. People do not
// comment to the agent: what it should do differently goes in Feedback, and a blocked card's answer
// rides on its retry ("Jawab & lanjutkan"). Comments are for the team only (below).
for (const action of ["reject", "retry"] as const) {
  nayaApi.post(`/tasks/:id/${action}`, ...team, async (c) => {
    allow(c, "review");
    const input = parseWith(nayaReviewSchema, await c.req.json().catch(() => ({})));
    const actor = await actorOf(c);
    const id = c.req.param("id");
    await assertSeesCard(c, id, input.board);
    const result = await bridge.review(id, action, input, actor);
    // The note itself stays in Hermes (the task's comments); the log records who did what.
    await audit(getWorkspaceId(c), actor.id, `naya.${action}`, "kanban_task", id, {
      board: input.board,
      assignee: result.assignee,
      from: result.status,
    });
    return c.json({ ok: true });
  });
}

// A card approved too early goes back to review; its checklist opens again for the same PICs.
nayaApi.post("/tasks/:id/rereview", ...team, async (c) => {
  allow(c, "review");
  const input = parseWith(nayaReviewSchema, await c.req.json().catch(() => ({})));
  const actor = await actorOf(c);
  const id = c.req.param("id");
  await assertSeesCard(c, id, input.board);
  const result = await reopenForReview(getWorkspaceId(c), input.board, id, input.note, actor);
  await audit(getWorkspaceId(c), actor.id, "naya.rereview", "kanban_task", id, { board: input.board, assignee: result.assignee, from: result.status });
  return c.json({ ok: true });
});

// Comments between people on a card stay in Naya (the agent never reads them); comments to the
// agent go to Hermes above.
nayaApi.get("/tasks/:id/team-comments", ...ownCard, async (c) => {
  const board = boardOf(c.req.query("board") || undefined);
  const rows = await db
    .select({ id: nayaTeamComments.id, author: users.name, body: nayaTeamComments.body, createdAt: nayaTeamComments.createdAt })
    .from(nayaTeamComments)
    .leftJoin(users, eq(users.id, nayaTeamComments.authorId))
    .where(and(eq(nayaTeamComments.workspaceId, getWorkspaceId(c)), eq(nayaTeamComments.board, board), eq(nayaTeamComments.taskId, c.req.param("id"))))
    .orderBy(asc(nayaTeamComments.createdAt));
  return c.json(rows.map((row) => ({ ...row, author: row.author ?? "Anggota tim" })));
});

nayaApi.post("/tasks/:id/team-comments", ...team, async (c) => {
  allow(c, "comment");
  const input = parseWith(nayaReviewSchema, await c.req.json().catch(() => ({})));
  const body = input.note?.trim();
  if (!body) throw new HttpError(400, "Komentar wajib diisi.");
  const actor = await actorOf(c);
  const id = c.req.param("id");
  await assertSeesCard(c, id, input.board);
  const board = boardOf(input.board);
  await db.insert(nayaTeamComments).values({ workspaceId: getWorkspaceId(c), board, taskId: id, authorId: actor.id, body });
  await audit(getWorkspaceId(c), actor.id, "naya.team_comment", "kanban_task", id, { board });
  return c.json({ ok: true });
});

// Arsip: off the board (Selesai included) without being lost; Pulihkan puts it back where it was,
// Hapus (an archived card, or a done one straight from Selesai) removes it for good, unless another
// card still waits on it (409 naming that card). Who did it, the deleted card's title and the status
// it had stay in audit_logs.
nayaApi.post("/tasks/:id/archive", ...team, async (c) => {
  allow(c, "archive");
  const input = parseWith(nayaReviewSchema, await c.req.json().catch(() => ({})));
  const actor = await actorOf(c);
  const id = c.req.param("id");
  await assertSeesCard(c, id, input.board);
  const result = await archiveCard(getWorkspaceId(c), id, input, actor);
  await audit(getWorkspaceId(c), actor.id, "naya.archive", "kanban_task", id, {
    board: input.board,
    title: result.title,
    assignee: result.assignee,
    from: result.status,
    with: result.archivedIds.filter((other) => other !== id),
  });
  return c.json({ ok: true, archivedIds: result.archivedIds });
});

nayaApi.post("/tasks/:id/unarchive", ...team, async (c) => {
  allow(c, "archive");
  const input = parseWith(nayaReviewSchema, await c.req.json().catch(() => ({})));
  const actor = await actorOf(c);
  const id = c.req.param("id");
  await assertSeesCard(c, id, input.board);
  const result = await unarchiveCard(getWorkspaceId(c), id, input, actor);
  await audit(getWorkspaceId(c), actor.id, "naya.unarchive", "kanban_task", id, { board: input.board, restored: result.restored });
  return c.json({ ok: true, restoredIds: result.restoredIds, restored: result.restored });
});

nayaApi.delete("/tasks/:id", ...team, async (c) => {
  allow(c, "delete");
  const id = c.req.param("id");
  const board = c.req.query("board") || undefined;
  await assertSeesCard(c, id, board);
  const result = await deleteCard(getWorkspaceId(c), id, board);
  await audit(getWorkspaceId(c), getActorId(c), "naya.delete", "kanban_task", id, {
    board,
    title: result.title,
    attachments: result.attachments,
    status: result.previousStatus ?? null,
  });
  return c.json({ ok: true });
});

/* ---------- The human half: PIC, checklist, Tugas Saya ---------- */

nayaApi.get("/people", anyone, async (c) => {
  const members = await listMembers(getWorkspaceId(c));
  // Who is santai and how much waits on whom is for those who assign work (leads too); others get names only.
  if (nayaSees(getActorRole(c), "allTasks") || (await leadOf(getWorkspaceId(c), await employeeOf(getWorkspaceId(c), getActorId(c)!)))) return c.json(members);
  return c.json(members.map((member) => ({ ...member, team: null, lead: null, presence: "absent", userId: null, load: 0 })));
});
nayaApi.get("/cards", ...team, async (c) => {
  const cards = await cardSummaries(getWorkspaceId(c));
  const own = await ownCards(c);
  return c.json(own ? cards.filter((card) => own.has(`${card.board}:${card.taskId}`)) : cards);
});
nayaApi.get("/inbox", ...team, async (c) => {
  const actor = await actorOf(c);
  const employeeId = await employeeOf(getWorkspaceId(c), actor.id);
  return c.json(await inbox(getWorkspaceId(c), employeeId, nayaCan(actor.role, "review"), await poolOf(getWorkspaceId(c), employeeId)));
});

nayaApi.get("/tasks/:id/checklist", ...ownCard, async (c) =>
  c.json(await getChecklist(getWorkspaceId(c), c.req.query("board") || undefined, c.req.param("id"))),
);

nayaApi.post("/tasks/:id/checklist/:item", ...team, async (c) => {
  const input = parseWith(nayaChecklistDecisionSchema, await c.req.json());
  const actor = await actorOf(c);
  const id = c.req.param("id");
  const employeeId = await employeeOf(getWorkspaceId(c), actor.id);
  const result = await decideItem(getWorkspaceId(c), input.board, id, c.req.param("item"), input, actor, {
    employeeId,
    canReview: nayaCan(actor.role, "review"),
    pool: await poolOf(getWorkspaceId(c), employeeId),
  });
  await audit(getWorkspaceId(c), actor.id, `naya.checklist.${input.status}`, "kanban_task", id, {
    board: input.board,
    item: c.req.param("item"),
    outcome: result.outcome,
  });
  // Approved: its instructor hears it now rather than at the next 10-minute check.
  if (result.outcome === "approve") void notifyCreators(getWorkspaceId(c)).catch(() => undefined);
  return c.json(result);
});

const canAssign = (c: Context) => {
  const role = getActorRole(c);
  if (!nayaCan(role, "review") && !nayaCan(role, "instruct")) throw new HttpError(403, "Peran Anda tidak diizinkan mengganti PIC.");
};

nayaApi.post("/tasks/:id/pic", ...team, async (c) => {
  canAssign(c);
  const input = parseWith(nayaPicSchema, await c.req.json());
  const id = c.req.param("id");
  const group = nayaGroupOf(input.pic);
  await setCardPic(getWorkspaceId(c), input.board, id, group ? null : input.pic, { group });
  await audit(getWorkspaceId(c), getActorId(c), "naya.pic", "kanban_task", id, { board: input.board, pic: input.pic });
  return c.json({ ok: true });
});

nayaApi.post("/tasks/:id/checklist/:item/pic", ...team, async (c) => {
  canAssign(c);
  const input = parseWith(nayaPicSchema, await c.req.json());
  const id = c.req.param("id");
  // A whole team takes a card, not a single item.
  if (nayaGroupOf(input.pic)) throw new HttpError(400, "Item checklist hanya bisa diberikan ke satu orang.");
  await setItemPic(getWorkspaceId(c), input.board, id, c.req.param("item"), input.pic);
  await audit(getWorkspaceId(c), getActorId(c), "naya.pic", "kanban_task", id, { board: input.board, item: c.req.param("item"), pic: input.pic });
  return c.json({ ok: true });
});

/** Who continues a card after review: PM/Admin choose the team and member, a lead the member of their team. */
nayaApi.post("/tasks/:id/next", ...team, async (c) => {
  const input = parseWith(nayaNextSchema, await c.req.json());
  const id = c.req.param("id");
  await assertSeesCard(c, id, input.board);
  const lead = await leadOf(getWorkspaceId(c), await employeeOf(getWorkspaceId(c), getActorId(c)!));
  await setNext(getWorkspaceId(c), input.board, id, input, { canPlan: nayaCan(getActorRole(c), "instruct"), lead });
  await audit(getWorkspaceId(c), getActorId(c), "naya.next", "kanban_task", id, { board: input.board, step: input.step, pic: input.pic });
  return c.json({ ok: true });
});

/** The repos a card continued to development may use (the workspace's GitHub). */
nayaApi.get("/github/repos", ...team, async (c) => {
  canAssign(c);
  return c.json({ repos: await listWorkspaceRepos(getWorkspaceId(c)) });
});

/** A reviewed card goes on to design or development: an AI agent drafts the requirement, then the most available designer or developer gets it. */
nayaApi.post("/tasks/:id/continue", ...team, async (c) => {
  canAssign(c);
  const input = parseWith(nayaContinueSchema, await c.req.json());
  const actor = await actorOf(c);
  const id = c.req.param("id");
  const created = await continueCard(getWorkspaceId(c), input.board, id, input.step, input.note, actor, input.githubRepo);
  await audit(getWorkspaceId(c), actor.id, "naya.continue", "kanban_task", id, { board: input.board, step: input.step, to: created.id, githubRepo: created.githubRepo });
  return c.json(created, 201);
});

/**
 * The worker, every 10 minutes (and claude-worker right after a handover): hand reviewed cards to
 * their PIC over WhatsApp, nudge overdue ones, then tell instructors what became of their cards.
 */
nayaApi.post("/notify", requireInternalOrRole("Owner", "Admin"), async (c) => {
  // Other workspaces have no Hermes cards to hand over; skipping keeps the worker's job green.
  if (!isOperatorWorkspace(getWorkspaceId(c))) return c.json({ skipped: true, reason: "not the operator workspace" });
  const handoffs = await notifyHandoffs(getWorkspaceId(c));
  return c.json({ ...handoffs, ...(await notifyCreators(getWorkspaceId(c))) });
});

/** claude-worker, once per incident: Claude Code on the host is logged out or over its limit. */
nayaApi.post("/worker-alert", requireInternalOrRole("Owner", "Admin"), async (c) => {
  if (!isOperatorWorkspace(getWorkspaceId(c))) throw new HttpError(403, "Tim AI di server ini hanya untuk workspace pengelolanya.");
  const input = parseWith(nayaWorkerAlertSchema, await c.req.json());
  return c.json(await notifyWorkerDown(getWorkspaceId(c), input.kind, input.message));
});

/* ---------- Video Reels (Owner/Admin; rendered by video-worker) ---------- */

nayaApi.route("/videos", videosApi);

/* ---------- Job Analyzer (Owner/Admin/PM; analyzed by job-worker) ---------- */

nayaApi.route("/jobs", jobsApi);

/* ---------- Job Radar (Owner/Admin/PM; remote UI/UX and developer openings, synced by the worker) ---------- */

nayaApi.route("/radar", radarApi);

/* ---------- Cek Laku (Owner/Admin/PM; judged by claude-worker/discuss.py) ---------- */

nayaApi.route("/ideas", ideasApi);

/* ---------- Brand Bible (Owner/Admin/PM edit; picked when instructing) ---------- */

nayaApi.route("/brands", brandsApi);

/* ---------- TUGAS discussions over WhatsApp (answered by claude-worker/discuss.py) ---------- */

nayaApi.route("/discussions", discussionsApi);

/* ---------- Images attached to instructions and feedback (read by claude-worker) ---------- */

nayaApi.route("/media", mediaApi);

/* ---------- Chat with an agent (SSE) ---------- */

nayaApi.post("/agents/:profile/chat", ...team, async (c) => {
  const profile = c.req.param("profile");
  const { messages } = parseWith(nayaChatSchema, await c.req.json());
  const last = messages[messages.length - 1];
  if (last?.role !== "user" || !last.content.trim()) throw new HttpError(400, "Pesan terakhir harus dari Anda.");
  const actor = await actorOf(c);
  const key = await chatKey(getWorkspaceId(c), profile, actor.role);
  void bridge.presence(profile, CHAT_PRESENCE_MS);
  await audit(getWorkspaceId(c), actor.id, "naya.chat", "naya_agent", profile);
  return proxyChat(profile, key, actor, messages.slice(-20), c.req.raw.signal);
});

/* ---------- Agent registry (Owner/Admin) ---------- */

nayaApi.get("/agents", anyone, async (c) => c.json(await listNayaAgents(getWorkspaceId(c))));

nayaApi.put("/agents/:profile", canManage, async (c) => {
  const input = parseWith(nayaAgentSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  const agent = await saveNayaAgent(workspaceId, c.req.param("profile"), input, getActorId(c));
  await audit(workspaceId, getActorId(c), "naya.agent.save", "naya_agent", agent.profile, {
    chatRoles: agent.chatRoles,
    isLead: agent.isLead,
    keyChanged: Boolean(input.apiKey),
  });
  return c.json(agent);
});

nayaApi.delete("/agents/:profile", canManage, async (c) => {
  const workspaceId = getWorkspaceId(c);
  const profile = c.req.param("profile");
  if (!(await deleteNayaAgent(workspaceId, profile))) return c.json({ error: "Not found" }, 404);
  await audit(workspaceId, getActorId(c), "naya.agent.delete", "naya_agent", profile);
  return c.json({ ok: true });
});

/* ---------- MCP tokens for Hermes agents (Owner/Admin; ops scopes Owner only) ---------- */

nayaApi.get("/tokens", canManage, async (c) => c.json(await listApiTokens(getWorkspaceId(c))));

nayaApi.post("/tokens", canManage, async (c) => {
  const { name, scopes } = parseWith(createApiTokenSchema, await c.req.json());
  const workspaceId = getWorkspaceId(c);
  if (scopes.some((scope) => (OWNER_ONLY_SCOPES as readonly string[]).includes(scope))) {
    if (getActorRole(c) !== "Owner") throw new HttpError(403, "Hanya Owner yang bisa memberi akses ops ke agent.");
    // Ops reaches the server's own containers, which serve every workspace.
    if (!isOperatorWorkspace(workspaceId)) throw new HttpError(403, "Akses ops hanya untuk workspace pengelola server.");
  }
  const actorId = getActorId(c);
  const { id, token } = await createApiToken(workspaceId, name, scopes, actorId);
  await audit(workspaceId, actorId, "naya.token.create", "api_token", id, { name, scopes });
  return c.json({ id, token }, 201);
});

nayaApi.delete("/tokens/:id", canManage, async (c) => {
  const id = c.req.param("id");
  const workspaceId = getWorkspaceId(c);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await revokeApiToken(workspaceId, id))) {
    return c.json({ error: "Not found" }, 404);
  }
  await audit(workspaceId, getActorId(c), "naya.token.revoke", "api_token", id);
  return c.json({ ok: true });
});
