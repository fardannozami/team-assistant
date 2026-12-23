import { timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { listAttachments, readAttachment } from './attachments.js'
import { hermesHome, type KanbanGraph } from './hermes-files.js'
import { archive, createInstruction, removeCard, review, taskId, boardSlug, unarchive, WriteError, type Actor, type ReviewAction } from './kanban-write.js'
import {
  attachmentCount,
  collectArchivedTasks,
  declareState,
  getActivity,
  getCalendar,
  getChannels,
  getDashboard,
  getOffice,
  getSnapshot,
  getTaskBoard,
  getTaskDetail,
  collectDeliverable,
  getUsage,
  invalidateTasks,
  isArchivedCard,
  kanbanGraph,
  PROFILE_NAME,
  systemRun,
  type Run,
} from './mission-control.js'

// hermes-bridge: runs inside the Hermes container and turns the `hermes` CLI (Kanban, status,
// usage, cron) into a small HTTP API for daily's API, which checks roles and keeps the audit log.
// Hermes' own API server covers chat but not the Kanban; its dashboard REST has no auth.
// Every request needs `Authorization: Bearer <BRIDGE_TOKEN>`.

export interface BridgeOptions {
  token: string
  run?: Run
  /** The board writes check against (tests pass a fixed one). */
  board?: typeof getTaskBoard
  /** Hermes' home: Kanban files and attachments are read from here (tests pass a temporary folder). */
  hermesHome?: string
}

/** `?fresh=1` (a manual refresh) skips the 10 s cache for anything older than 2 s. */
const FRESH_WINDOW_MS = 8_000
const MAX_PRESENCE_MS = 10 * 60_000
const ARCHIVED = 'Kartu ini sudah diarsipkan. Pulihkan dulu untuk mengubahnya.'

function bearerMatches(header: string | undefined, token: string): boolean {
  const given = Buffer.from((header ?? '').replace(/^Bearer\s+/i, ''))
  const expected = Buffer.from(token)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

function actorOf(value: unknown): Actor {
  const actor = (value ?? {}) as Partial<Actor>
  if (typeof actor.id !== 'string' || typeof actor.name !== 'string' || !actor.name.trim()) throw new WriteError('actor wajib ada.')
  return { id: actor.id, name: actor.name.trim().slice(0, 80), role: typeof actor.role === 'string' ? actor.role : null }
}

export function createBridge(options: BridgeOptions): Hono {
  if (options.token.length < 16) throw new Error('BRIDGE_TOKEN must be at least 16 characters')
  const run = options.run ?? systemRun
  const board = options.board ?? getTaskBoard
  const home = options.hermesHome ?? hermesHome()
  const app = new Hono()

  app.get('/health', (c) => c.json({ ok: true }))
  app.use('*', async (c, next) => {
    if (c.req.path === '/health') return next()
    if (!bearerMatches(c.req.header('authorization'), options.token)) return c.json({ error: 'Unauthorized' }, 401)
    return next()
  })
  app.onError((error, c) => {
    if (error instanceof WriteError) return c.json({ error: error.message }, error.status as 400)
    console.error('hermes-bridge request failed:', error instanceof Error ? error.message : error)
    return c.json({ error: 'Internal error' }, 500)
  })

  const now = (fresh: string | undefined) => Date.now() + (fresh === '1' ? FRESH_WINDOW_MS : 0)
  const body = async (c: { req: { json: () => Promise<unknown> } }) => {
    const value = await c.req.json().catch(() => ({}))
    return (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  }

  // ---- Reads
  app.get('/runtime', async (c) => c.json(await getSnapshot(now(c.req.query('fresh')))))
  app.get('/tasks', async (c) => c.json(await board(now(c.req.query('fresh')))))
  // Naya's Arsip column, loaded when someone opens it (the board above never lists archived cards).
  app.get('/tasks/archived', async (c) => {
    const slug = boardSlug(c.req.query('board'))
    return c.json(await collectArchivedTasks({ board: slug, limit: Number(c.req.query('limit')) || undefined }, home, run))
  })
  app.get('/tasks/:id', async (c) => {
    const detail = await getTaskDetail(c.req.param('id'), Date.now(), c.req.query('board') || undefined, home, run)
    return detail ? c.json(detail) : c.json({ error: 'Task tidak dikenal.' }, 404)
  })
  // Files an agent attached to a task, such as a research result kept from its workspace. An
  // archived card keeps them readable until it is deleted.
  const knownTask = async (id: string, slug: string | undefined) => {
    const snapshot = await board(Date.now())
    if (snapshot.tasks.availability === 'available' && !snapshot.tasks.data.some((item) => item.id === id && item.board === slug) && !(await isArchivedCard(id, slug, home, run))) throw new WriteError('Task tidak dikenal.', 404)
  }
  /** The card's board as archiving checks it: Hermes unreadable is a 502, a board that is not there a 404. */
  const graphOf = async (id: string, slug: string | undefined): Promise<KanbanGraph> => {
    let graph: KanbanGraph | null
    try {
      graph = await kanbanGraph(id, slug, home, run)
    } catch {
      throw new WriteError('Kanban Hermes tidak bisa dibaca.', 502)
    }
    if (!graph) throw new WriteError('Board tidak dikenal.', 404)
    return graph
  }
  // The agent's latest result in full, for Naya's downloads (.docx, .xlsx, ...).
  app.get('/tasks/:id/deliverable', async (c) => {
    const id = taskId(c.req.param('id'))
    const slug = boardSlug(c.req.query('board'))
    await knownTask(id, slug)
    const deliverable = await collectDeliverable(id, run, slug)
    if (deliverable.availability !== 'available') return c.json({ error: 'Hasil tugas tidak bisa dibaca dari Hermes.' }, 503)
    return deliverable.data ? c.json(deliverable.data) : c.json({ error: 'Belum ada hasil agent di kartu ini.' }, 404)
  })
  app.get('/tasks/:id/attachments', async (c) => {
    const id = taskId(c.req.param('id'))
    const slug = boardSlug(c.req.query('board'))
    await knownTask(id, slug)
    return c.json({ attachments: await listAttachments(id, slug, run) })
  })
  app.get('/tasks/:id/attachments/:attachment', async (c) => {
    const id = taskId(c.req.param('id'))
    const slug = boardSlug(c.req.query('board'))
    const attachmentId = Number(c.req.param('attachment'))
    if (!Number.isSafeInteger(attachmentId) || attachmentId < 1) throw new WriteError('Lampiran tidak dikenal.')
    await knownTask(id, slug)
    const { attachment, data } = await readAttachment(id, attachmentId, slug, { run, home: options.hermesHome })
    return c.body(data as unknown as ArrayBuffer, 200, {
      'content-type': attachment.contentType ?? 'application/octet-stream',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
      'x-content-type-options': 'nosniff',
    })
  })
  app.get('/office', async (c) => c.json(await getOffice(now(c.req.query('fresh')))))
  app.get('/usage', async (c) => c.json(await getUsage(Number(c.req.query('days')) || 7, now(c.req.query('fresh')))))
  app.get('/calendar', async (c) => c.json(await getCalendar(now(c.req.query('fresh')))))
  app.get('/dashboard', async (c) => c.json(await getDashboard(now(c.req.query('fresh')))))
  app.get('/activity', async (c) => c.json(await getActivity(now(c.req.query('fresh')))))
  app.get('/channels', async (c) => c.json(await getChannels(now(c.req.query('fresh')))))

  // ---- Writes (daily's API has already checked the person's role)
  app.post('/tasks', async (c) => {
    const input = await body(c)
    try {
      return c.json(await createInstruction({ title: input.title, body: input.body, board: input.board, assignee: input.assignee, parent: input.parent, idempotencyKey: input.idempotencyKey }, actorOf(input.actor), run))
    } finally {
      invalidateTasks()
    }
  })
  for (const action of ['approve', 'changes', 'reject', 'comment', 'retry', 'rereview'] as ReviewAction[]) {
    app.post(`/tasks/:id/${action}`, async (c) => {
      const input = await body(c)
      const id = taskId(c.req.param('id'))
      const slug = boardSlug(input.board)
      const actor = actorOf(input.actor)
      // Only tasks on the board snapshot can be changed, in a state that allows it.
      const task = (await board(Date.now() + FRESH_WINDOW_MS)).tasks.data.find((item) => item.id === id && item.board === slug)
      // An archived card is read only: it comes back with Pulihkan first.
      if (!task) throw (await isArchivedCard(id, slug, home, run)) ? new WriteError(ARCHIVED, 409) : new WriteError('Task tidak dikenal.', 404)
      try {
        await review(action, id, task.status, input.note, slug, actor, run)
      } finally {
        invalidateTasks()
      }
      return c.json({ ok: true, assignee: task.assignee ?? null, status: task.status })
    })
  }

  // ---- Arsip (daily's API keeps who archived each card, its status then, and the audit log)
  app.post('/tasks/:id/archive', async (c) => {
    const input = await body(c)
    const id = taskId(c.req.param('id'))
    const slug = boardSlug(input.board)
    const actor = actorOf(input.actor)
    const graph = await graphOf(id, slug)
    try {
      const { archived } = await archive(id, slug, { note: input.note, cascade: input.cascade }, actor, graph, run)
      const card = graph.cards.get(id)!
      return c.json({ ok: true, archivedIds: archived.map((item) => item.id), archived, title: card.title, assignee: card.assignee ?? null, status: card.status })
    } finally {
      invalidateTasks()
    }
  })
  app.post('/tasks/:id/unarchive', async (c) => {
    const input = await body(c)
    const id = taskId(c.req.param('id'))
    const slug = boardSlug(input.board)
    const actor = actorOf(input.actor)
    try {
      const { restored } = await unarchive(id, slug, { note: input.note, from: input.from }, actor, run)
      return c.json({ ok: true, restoredIds: restored.map((item) => item.id), restored })
    } finally {
      invalidateTasks()
    }
  })
  // For good: an archived card, or a done card straight from Selesai; never one another card still waits on.
  app.delete('/tasks/:id', async (c) => {
    const id = taskId(c.req.param('id'))
    const slug = boardSlug(c.req.query('board'))
    const graph = await graphOf(id, slug)
    const status = graph.cards.get(id)?.status
    const attachments = status === 'archived' || status === 'done' ? await attachmentCount(id, slug, home, run).catch(() => null) : 0
    try {
      return c.json({ ok: true, ...(await removeCard(id, slug, graph, attachments, run)) })
    } finally {
      invalidateTasks()
    }
  })

  /** An agent is talking to someone in Naya right now: it walks to the meeting room. */
  app.post('/presence', async (c) => {
    const input = await body(c)
    const agent = input.agent
    if (typeof agent !== 'string' || !PROFILE_NAME.test(agent)) throw new WriteError('Agent tidak dikenal.')
    const forMs = Math.min(Math.max(Number(input.forMs) || 90_000, 5_000), MAX_PRESENCE_MS)
    declareState(agent, 'Collaborating', forMs)
    return c.json({ ok: true })
  })

  app.notFound((c) => c.json({ error: 'Not found' }, 404))
  return app
}
