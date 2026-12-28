// Answers Naya's API calls (`/__mock/naya/*`, what `/api/*` maps to in mock mode) with the shapes
// the real API (apps/api/src/modules/naya) returns, including its per-role refusals.

import { nayaBrandPrompt, nayaBrandSchema, nayaIdeaSchema, nayaJobImportSchema, nayaJobSchema, nayaJobUpdateSchema, nayaRadarMarkSchema, type NayaBrandInput } from '@repo/shared'
import type { Me } from '../src/access.ts'
import { inputOf, type BrandInput } from '../src/pages/brands/brand-model.ts'
import type { Job, Section } from '../src/pages/jobs/job-model.ts'
import type { Platform, Video, VoiceProvider } from '../src/pages/videos/video-model.ts'
import type { AgentUsage, ChecklistStatus, DashboardSnapshot, OfficeStation, OfficeSummary, TaskDetail, UsageInsights } from '../src/types.ts'
import * as F from './fixtures.ts'
import { posterSvg, reelBlob, screenshotSvg, sketchSvg, svgBlob, dataUrlBlob } from './media.ts'
import { frozen, SCENARIO } from './scenario.ts'
import * as W from './world.ts'

type Body = Record<string, unknown>
interface Context { params: Record<string, string>; query: URLSearchParams; body: Body; persona: F.Persona; me: Me; signal: AbortSignal | null }
type Handler = (context: Context) => Response | Promise<Response>

const now = () => new Date().toISOString()
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const fail = (status: number, error: string) => json({ error }, status)
const ok = () => json({ ok: true })
const file = (body: Blob | string, type: string) => new Response(body, { headers: { 'content-type': type } })
const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
const available = <T>(data: T) => ({ availability: 'available' as const, data })
/** A copy without the given keys. */
const omit = <T extends object, K extends keyof T>(value: T, keys: K[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !(keys as PropertyKey[]).includes(key))) as Omit<T, K>

const NOT_FOR_ROLE = 'Halaman ini tidak tersedia untuk peran Anda.'
type View = keyof Me['can']['see']
function sees(context: Context, view: View) {
  if (!context.me.can.see[view]) throw new W.HttpError(403, NOT_FOR_ROLE)
}
function allow(context: Context, action: 'instruct' | 'review' | 'comment' | 'archive' | 'delete') {
  // `archive` and `delete` are in what meOf sends, not (yet) in Me's type.
  if (Reflect.get(context.me.can, action) !== true) throw new W.HttpError(403, 'Peran Anda tidak diizinkan melakukan ini.')
}
const canAssign = (context: Context) => {
  if (!context.me.can.review && !context.me.can.instruct) throw new W.HttpError(403, 'Peran Anda tidak diizinkan mengganti PIC.')
}

/** A card this person may open (Employees: only their own), else 404 as the API answers. */
function card(context: Context, board = text(context.body.board) ?? context.query.get('board')): W.TaskRecord {
  const task = W.findTask(context.params.id!, board)
  const own = W.visibleKeys(context.persona)
  if (!task || (own && !own.has(W.keyOf(task)))) throw new W.HttpError(404, 'Task tidak dikenal.')
  return task
}

const routes: { method: string; pattern: RegExp; keys: string[]; handler: Handler }[] = []
function on(method: string, path: string, handler: Handler) {
  const keys: string[] = []
  const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, key: string) => { keys.push(key); return '([^/]+)' })}$`)
  routes.push({ method, pattern, keys, handler })
}

/* ---------- Who am I ---------- */

on('GET', 'me', ({ me }) => json(me))
on('GET', 'agents', () => json(F.NAYA_AGENTS))

/* ---------- Hermes reads: office, dashboard, activity ---------- */

function summary(stations: OfficeStation[]): OfficeSummary {
  const count = (...states: OfficeStation['state'][]) => stations.filter((station) => states.includes(station.state)).length
  return { declared: stations.length, active: count('Working', 'Reviewing', 'Collaborating'), idle: count('Idle'), offline: count('Offline'), unknown: count('Unknown'), gatewaysReachable: F.PROFILES.filter((profile) => profile.gateway === 'Running').length, gatewaysDeclared: F.PROFILES.length }
}

const runtime = () => ({
  profiles: available(F.PROFILES),
  openCode: available('1.14.2'),
  claudeCode: available('2.1.12 (Claude Code)'),
  fetchedAt: now(),
})

on('GET', 'office', () => {
  const stations = F.agentStations()
  return json({ stations, summary: summary(stations), fetchedAt: now() })
})
on('GET', 'runtime', (context) => { sees(context, 'agents'); return json(runtime()) })
on('GET', 'activity', () => json({ sessions: available(F.SESSIONS), fetchedAt: now() }))
on('GET', 'channels', () => json({ channels: available(F.CHANNELS), activeSessions: 3, fetchedAt: now() }))
on('GET', 'calendar', (context) => { sees(context, 'calendar'); return json({ jobs: available(F.CRON_JOBS), fetchedAt: now() }) })

on('GET', 'dashboard', () => {
  const byStatus: Record<string, number> = {}
  for (const task of W.world.tasks) byStatus[task.status] = (byStatus[task.status] ?? 0) + 1
  const stations = F.agentStations()
  const future = F.CRON_JOBS.filter((job) => job.status !== 'paused' && job.nextRun && Date.parse(job.nextRun) > Date.now()).map((job) => job.nextRun!).sort()
  const dashboard: DashboardSnapshot = {
    runtime: runtime(),
    tasks: { availability: 'available', total: W.world.tasks.length, byStatus, assigned: W.world.tasks.filter((task) => task.assignee).length },
    calendar: { availability: 'available', total: F.CRON_JOBS.length, active: F.CRON_JOBS.filter((job) => job.status !== 'paused').length, paused: F.CRON_JOBS.filter((job) => job.status === 'paused').length, ...(future[0] ? { nextRun: future[0] } : {}) },
    activity: { availability: 'available', total: F.SESSIONS.length, latest: F.SESSIONS[0] },
    knowledge: { availability: 'available', total: Object.values(F.SKILL_CATEGORIES).reduce((sum, value) => sum + value, 0), byCategory: F.SKILL_CATEGORIES },
    channels: { availability: 'available', total: F.CHANNELS.length, connected: F.CHANNELS.filter((channel) => channel.status === 'Connected').length, activeSessions: 3 },
    office: summary(stations),
    commands: { total: 1284, failed: 7, averageMs: 412 },
    fetchedAt: now(),
  }
  return json(dashboard)
})

/* ---------- Token usage (hermes insights), scaled to the period ---------- */

const USAGE = [
  { agent: 'naya', model: 'gemini-3.5-flash', tokens: 410_000, sessions: 14, tools: 120, sources: { kanban: 0.55, cron: 0.2, whatsapp: 0.25 } },
  { agent: 'default', model: 'gemini-3.5-flash-lite', tokens: 260_000, sessions: 22, tools: 64, sources: { whatsapp: 0.6, api: 0.25, cli: 0.15 } },
  { agent: 'pm', model: 'gemini-3.5-flash-lite', tokens: 175_000, sessions: 9, tools: 41, sources: { kanban: 0.7, cron: 0.3 } },
  { agent: 'claude-code', model: 'claude-sonnet-5-5', tokens: 940_000, sessions: 6, tools: 310, sources: { kanban: 0.8, cli: 0.2 } },
  { agent: 'opencode', model: 'opencode/default', tokens: 0, sessions: 0, tools: 0, sources: {} },
]
const PRICE: Record<string, [number, number]> = { 'gemini-3.5-flash': [0.3, 2.5], 'gemini-3.5-flash-lite': [0.1, 0.4], 'claude-sonnet-5-5': [3, 15], 'opencode/default': [0, 0] }

function usage(days: number) {
  const factor = days === 1 ? 1 : days === 7 ? 6.4 : days === 30 ? 25.5 : days * 0.85
  const agents: AgentUsage[] = USAGE.map((base) => {
    const total = Math.round(base.tokens * factor)
    const inputTokens = Math.round(total * 0.78)
    const outputTokens = total - inputTokens
    const [inPrice, outPrice] = PRICE[base.model]!
    const costUsd = Number(((inputTokens * inPrice + outputTokens * outPrice) / 1_000_000).toFixed(4))
    const sessions = Math.round(base.sessions * factor)
    const calls = Math.round(base.tools * factor)
    const insights: UsageInsights = {
      days, sessions, messages: sessions * 9, toolCalls: calls, inputTokens, outputTokens, totalTokens: total, costUsd, estimatedCost: `$${costUsd.toFixed(2)}`,
      models: total ? [{ model: base.model, sessions, tokens: total }] : [],
      tools: calls ? [{ tool: 'web_search', calls: Math.round(calls * 0.4) }, { tool: 'kanban', calls: Math.round(calls * 0.35) }, { tool: 'terminal', calls: calls - Math.round(calls * 0.4) - Math.round(calls * 0.35) }] : [],
      sources: Object.entries(base.sources).map(([source, share]) => ({ source, sessions: Math.max(1, Math.round(sessions * share)), tokens: Math.round(total * share) })),
      ...(total ? { topSession: { tokens: Math.round(total * 0.18), date: F.localDay(-1) } } : {}),
    }
    return { agent: base.agent, availability: 'available', usage: insights }
  })
  agents.splice(3, 0, { agent: 'ceo', availability: 'unavailable', error: 'hermes insights gagal: gateway profil ceo sedang berhenti.' })
  const merge = <K extends string>(rows: Record<K, string | number>[], key: K, fields: string[]) => {
    const map = new Map<string, Record<string, string | number>>()
    for (const row of rows) {
      const entry = map.get(String(row[key])) ?? { [key]: row[key] }
      for (const field of fields) entry[field] = Number(entry[field] ?? 0) + Number((row as Record<string, unknown>)[field] ?? 0)
      map.set(String(row[key]), entry)
    }
    return [...map.values()]
  }
  const live = agents.flatMap((agent) => (agent.usage ? [agent.usage] : []))
  const sum = (field: 'sessions' | 'messages' | 'toolCalls' | 'inputTokens' | 'outputTokens' | 'totalTokens') => live.reduce((total, item) => total + item[field], 0)
  return {
    days, agents,
    totals: { sessions: sum('sessions'), messages: sum('messages'), toolCalls: sum('toolCalls'), inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), totalTokens: sum('totalTokens'), costUsd: Number(live.reduce((total, item) => total + (item.costUsd ?? 0), 0).toFixed(4)) },
    models: merge(live.flatMap((item) => item.models), 'model', ['sessions', 'tokens']),
    sources: merge(live.flatMap((item) => item.sources), 'source', ['sessions', 'tokens']),
    tools: merge(live.flatMap((item) => item.tools), 'tool', ['calls']),
    fetchedAt: now(),
  }
}
on('GET', 'usage', (context) => { sees(context, 'usage'); return json(usage(Number(context.query.get('days')) || 7)) })

/* ---------- The human team ---------- */

on('GET', 'team', ({ me }) => {
  const members = F.PEOPLE.map((person) => ({
    id: person.id, name: person.name, team: person.team, shift: person.shift, date: F.localDay(person.shift === 'night' ? -1 : 0), presence: person.presence,
    ...(person.offShift ? { offShift: true } : {}),
    tasks: me.can.see.allTasks || person.id === me.user.employeeId ? person.tasks : [],
  }))
  return json({ members, fetchedAt: now() })
})
on('GET', 'people', ({ me }) => {
  const members = W.members()
  if (me.can.see.allTasks || me.user.lead) return json(members)
  return json(members.map((member) => ({ ...member, team: null, lead: null, presence: 'absent', userId: null, load: 0 })))
})
on('GET', 'cards', ({ persona }) => {
  const own = W.visibleKeys(persona)
  return json(W.cardSummaries().filter((summary) => !own || own.has(`${summary.board}:${summary.taskId}`)))
})
on('GET', 'inbox', ({ persona }) => json(W.inbox(persona)))

/* ---------- Kanban ---------- */

on('GET', 'tasks', ({ persona }) => {
  const own = W.visibleKeys(persona)
  const sees = (task: W.TaskRecord) => !own || own.has(W.keyOf(task))
  // Scenario "Sebagian gagal": the Marketing board cannot be read, the others still come back.
  const failedBoards = SCENARIO === 'sebagian' ? ['marketing'] : []
  // Hermes lists open cards only; archived ones are counted per board (Arsip's counter: those this person may open).
  const tasks = W.world.tasks
    .filter((task) => task.status !== 'archived' && sees(task) && !failedBoards.includes(task.board))
    .map((task) => ({ id: task.id, title: task.title, status: task.status, assignee: task.assignee, priority: task.priority, board: task.board, private: task.private }))
  const boards = ['default', 'marketing'].filter((slug) => !failedBoards.includes(slug)).map((slug) => ({
    slug, name: slug === 'default' ? 'Default' : 'Marketing', current: slug === 'default',
    total: W.world.tasks.filter((task) => task.board === slug && task.status !== 'archived').length,
    archived: W.world.tasks.filter((task) => task.board === slug && task.status === 'archived' && sees(task)).length,
  }))
  return json({ tasks: available(tasks), boards, ...(failedBoards.length ? { failedBoards } : {}), fetchedAt: now() })
})

// The Arsip column, loaded when it is opened: most recently archived first, with who archived each card and from
// which status (the API adds those). Before tasks/:id, which would take "archived" as an id.
on('GET', 'tasks/archived', ({ persona, query }) => {
  const own = W.visibleKeys(persona)
  const board = query.get('board')
  const limit = Math.min(Math.max(Math.trunc(Number(query.get('limit')) || 50), 1), 200)
  const tasks = W.world.tasks
    .filter((task) => task.status === 'archived' && (!board || task.board === board) && (!own || own.has(W.keyOf(task))))
    .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''))
    .slice(0, limit)
    .map((task) => ({ id: task.id, title: task.title, status: task.status, assignee: task.assignee, priority: task.priority, board: task.board, archivedAt: task.archivedAt, archivedBy: task.archivedBy ?? null, archivedFrom: task.archivedFrom ?? null }))
  return json({ tasks: available(tasks), fetchedAt: now() })
})

/** An event payload as the bridge sends it: JSON text cut at 400 characters (mission-control.ts clean). */
const payload = (value: Record<string, unknown>) => JSON.stringify(value).slice(0, 400)

/**
 * The comments as Hermes holds them: the agent's work is its latest comment (what the export and the bridge's
 * deliverable read), cut at 4,000 characters in the detail. The world keeps that work in `result`, so it is put
 * into the agent's latest comment here (or added as one).
 */
function hermesComments(task: W.TaskRecord): TaskDetail['comments'] {
  const comments = task.comments.map((comment) => ({ ...comment, body: comment.body.slice(0, 4000) }))
  if (!task.result || !task.assignee) return comments
  let at = comments.length - 1
  while (at >= 0 && (comments[at]!.author !== task.assignee || comments[at]!.body.startsWith('BLOCKED:'))) at--
  if (at >= 0) comments[at] = { ...comments[at]!, body: `${task.comments[at]!.body}\n\n${task.result}`.slice(0, 4000) }
  else comments.push({ author: task.assignee, body: task.result.slice(0, 4000), createdAt: task.items[0]?.handedAt ?? task.completedAt ?? task.startedAt })
  return comments
}

/** Hermes's `result`: the latest summary while the card is worked on, the reviewer's approval once it is done (kanban-write.ts). */
function hermesResult(task: W.TaskRecord): string | undefined {
  if (task.status === 'done') {
    const persona = Object.values(F.PERSONAS).find((item) => item.employeeId === task.pic)
    const person = F.PEOPLE.find((item) => item.id === task.pic)
    const approver = W.world.approvals.get(task.id) ?? (persona ? W.who(persona) : person ? W.who({ name: person.name, role: person.team ?? '' }) : 'Reviewer')
    return `Disetujui oleh ${approver}: Semua ${task.items.length} item checklist Selesai.`
  }
  return task.result ? 'Hasil diserahkan untuk review.' : undefined
}

function detail(task: W.TaskRecord): TaskDetail {
  // Payloads are JSON, as Hermes sends them ({"profile":"naya-2a"}); a long reason is cut mid-string.
  const events: TaskDetail['events'] = [{ kind: 'created', detail: payload({ created_by: task.createdBy }), createdAt: task.createdAt }]
  if (task.startedAt) events.push({ kind: 'claimed', detail: payload({ profile: task.assignee }), createdAt: task.startedAt, runId: `run_${task.id}` })
  if (task.status === 'review') events.push({ kind: 'handoff', detail: payload({ status: 'review', summary: 'Menunggu review PIC' }), createdAt: task.items[0]?.handedAt ?? undefined, runId: `run_${task.id}` })
  if (task.status === 'blocked') events.push({ kind: 'blocked', detail: payload({ reason: task.lastError ?? 'Ditahan', run_id: `run_${task.id}` }), runId: `run_${task.id}` })
  if (task.completedAt) events.push({ kind: 'completed', detail: payload({ status: 'done' }), createdAt: task.completedAt, runId: `run_${task.id}` })
  // Hermes' archived event has no payload; who did it and from which status is the API's.
  if (task.archivedAt) events.push({ kind: 'archived', detail: '', createdAt: task.archivedAt })
  const runs: TaskDetail['runs'] = task.startedAt ? [{
    id: `run_${task.id}`, profile: task.assignee, status: task.status === 'running' ? 'running' : 'finished',
    outcome: task.status === 'blocked' ? 'blocked' : task.status === 'running' ? undefined : 'completed',
    summary: task.result ? 'Hasil diserahkan untuk review.' : undefined, error: task.lastError, startedAt: task.startedAt, endedAt: task.completedAt,
  }] : []
  return {
    id: task.id, title: task.title, status: task.status, assignee: task.assignee, priority: task.priority, skills: task.skills, model: task.model,
    createdAt: task.createdAt, createdBy: task.createdBy, startedAt: task.startedAt, completedAt: task.completedAt, body: task.body, result: hermesResult(task),
    lastError: task.lastError, parents: task.parents, children: task.children, comments: hermesComments(task), events, runs,
  }
}

on('GET', 'tasks/:id', (context) => json({ task: available(detail(card(context))), fetchedAt: now() }))
on('POST', 'tasks', (context) => {
  allow(context, 'instruct')
  const title = text(context.body.title)?.trim()
  if (!title) return fail(400, 'Judul wajib diisi')
  return json(W.instruct({ title, body: text(context.body.body), pic: text(context.body.pic), next: text(context.body.next) as 'design' | 'development' | 'none' | undefined, board: text(context.body.board), brandId: text(context.body.brandId) }, context.persona), 201)
})
for (const action of ['reject', 'retry'] as const) {
  on('POST', `tasks/:id/${action}`, (context) => {
    allow(context, 'review')
    W.review(card(context), action, text(context.body.note), context.persona)
    return ok()
  })
}
on('POST', 'tasks/:id/archive', (context) => {
  allow(context, 'archive')
  return json(W.archive(card(context), text(context.body.note), context.persona))
})
on('POST', 'tasks/:id/unarchive', (context) => {
  allow(context, 'archive')
  return json(W.unarchive(card(context), text(context.body.note), context.persona))
})
// Hapus: an archived card, or a done one, for good (409 while another card still waits on it). A card that is gone
// already answers as the API does.
on('DELETE', 'tasks/:id', (context) => {
  allow(context, 'delete')
  const board = context.query.get('board')
  if (!W.findTask(context.params.id!, board)) return fail(404, 'Kartu sudah tidak ada.')
  W.removeCard(card(context, board))
  return ok()
})
on('GET', 'tasks/:id/team-comments', (context) => json(card(context).teamComments))
on('POST', 'tasks/:id/team-comments', (context) => {
  allow(context, 'comment')
  const note = text(context.body.note)?.trim()
  if (!note) return fail(400, 'Komentar wajib diisi.')
  card(context).teamComments.push({ id: W.uuid(), author: context.persona.name, body: note, createdAt: now() })
  return ok()
})
on('GET', 'tasks/:id/checklist', (context) => json(W.checklistOf(card(context))))
on('POST', 'tasks/:id/checklist/:item', (context) => json({ outcome: W.decide(card(context), context.params.item!, text(context.body.status) as ChecklistStatus, text(context.body.note), context.persona) }))
on('POST', 'tasks/:id/pic', (context) => { canAssign(context); W.setCardPic(card(context), text(context.body.pic) ?? null); return ok() })
on('POST', 'tasks/:id/checklist/:item/pic', (context) => {
  canAssign(context)
  const pic = text(context.body.pic) ?? null
  if (pic?.startsWith('all:')) return fail(400, 'Item checklist hanya bisa diberikan ke satu orang.')
  const row = card(context).items.find((item) => item.id === context.params.item)
  if (!row) return fail(404, 'Item checklist tidak dikenal.')
  row.picEmployeeId = pic
  return ok()
})
on('POST', 'tasks/:id/next', (context) => {
  W.setNext(card(context), { step: text(context.body.step) as 'design' | 'development' | 'none' | undefined, pic: text(context.body.pic) ?? null }, context.persona)
  return ok()
})
on('GET', 'github/repos', (context) => { canAssign(context); return json({ repos: F.REPOS }) })
on('POST', 'tasks/:id/continue', (context) => {
  canAssign(context)
  const step = text(context.body.step)
  if (step !== 'design' && step !== 'development') return fail(400, 'Langkah tidak dikenal.')
  return json(W.continueCard(card(context), step, text(context.body.note), text(context.body.githubRepo), context.persona), 201)
})

on('GET', 'tasks/:id/attachments', (context) => json({ attachments: card(context).attachments.map((attachment) => omit(attachment, ['content'])) }))
on('GET', 'tasks/:id/attachments/:file', (context) => {
  const attachment = card(context).attachments.find((item) => String(item.id) === context.params.file)
  return attachment ? file(attachment.content, attachment.contentType ?? 'application/octet-stream') : fail(404, 'Lampiran tidak ditemukan.')
})

/* ---------- Exports of a card's result ---------- */

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!)
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim().replace(/\*\*/g, ''))
function tablesOf(markdown: string): string[][][] {
  const tables: string[][][] = []
  const lines = markdown.split('\n')
  for (let index = 0; index < lines.length; index++) {
    if (!lines[index]!.trim().startsWith('|') || !/^\|\s*:?-{3,}/.test(lines[index + 1]?.trim() ?? '')) continue
    const rows = [cells(lines[index]!)]
    index += 2
    while (index < lines.length && lines[index]!.trim().startsWith('|')) rows.push(cells(lines[index++]!))
    tables.push(rows)
  }
  return tables
}
const tableHtml = (rows: string[][]) => `<table border="1" cellpadding="4">${rows.map((row, index) => `<tr>${row.map((cell) => index ? `<td>${escapeHtml(cell)}</td>` : `<th>${escapeHtml(cell)}</th>`).join('')}</tr>`).join('')}</table>`
function markdownHtml(markdown: string): string {
  const tables = tablesOf(markdown)
  let table = 0
  return markdown.split(/\n{2,}/).map((block) => {
    if (block.trim().startsWith('|')) return tables[table] ? tableHtml(tables[table++]!) : ''
    const heading = /^(#{1,3})\s+(.*)$/.exec(block.trim())
    if (heading) return `<h${heading[1]!.length}>${escapeHtml(heading[2]!)}</h${heading[1]!.length}>`
    if (/^\s*([-*]|\d+\.)\s/.test(block)) return `<ul>${block.split('\n').map((line) => `<li>${escapeHtml(line.replace(/^\s*([-*]|\d+\.)\s+/, ''))}</li>`).join('')}</ul>`
    return `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`
  }).join('\n')
}

on('GET', 'tasks/:id/export', (context) => {
  const task = card(context)
  if (!task.result) return fail(404, 'Belum ada hasil agent untuk kartu ini.')
  const format = context.query.get('format')
  const tables = tablesOf(task.result)
  const slides = task.exportInfo?.slides ?? 0
  if (!format) return json({ title: task.title, author: task.assignee ?? null, createdAt: task.completedAt ?? task.comments.at(-1)?.createdAt ?? null, tables: tables.length, slides, deckSource: null })
  const page = (body: string) => `<html><head><meta charset="utf-8"><title>${escapeHtml(task.title)}</title></head><body><h1>${escapeHtml(task.title)}</h1>${body}</body></html>`
  if (format === 'doc') return file(page(markdownHtml(task.result)), 'application/msword')
  if (format === 'pptx' && !slides) return fail(409, 'Hasil ini belum berbentuk slide. Minta revisi lewat Feedback: "jadikan pitch deck".')
  if (['xls', 'csv', 'xlsx'].includes(format) && !tables.length) return fail(409, 'Hasil ini tidak punya tabel untuk dijadikan Excel atau CSV.')
  if (format === 'xls') return file(page(tables.map(tableHtml).join('<br>')), 'application/vnd.ms-excel')
  if (format === 'csv') return file('﻿' + tables.map((rows) => rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n')).join('\n\n'), 'text/csv;charset=utf-8')
  return fail(409, `Mode mock: file .${format} hanya dibuat oleh API asli. Coba Word 97-2003 (.doc), Excel 97-2003 (.xls), atau CSV.`)
})

/* ---------- Chat with an agent (Server-Sent Events) ---------- */

const TOOLS: Record<string, string[]> = { naya: ['Membaca Kanban Hermes', 'Mencari di web'], default: ['Membaca data daily lewat MCP'], ceo: ['Membaca laporan kesehatan proyek'] }

/** A canned reply; the chat shows plain text (no Markdown), as Hermes' replies are. */
function answer(agent: string, question: string, persona: F.Persona): string {
  const first = persona.name.split(' ')[0]
  const count = (status: string) => W.world.tasks.filter((task) => task.status === status).length
  if (/tugas|task|kanban|kartu|review/i.test(question)) {
    const waiting = W.world.tasks.filter((task) => task.status === 'review').map((task) => `• ${task.title} (#${task.id})`).join('\n')
    return `Baik, ${first}. Ringkasan Kanban saat ini: ${count('running')} dikerjakan AI, ${count('review')} menunggu review, ${count('blocked')} tertahan, ${count('done')} selesai.\n\nYang menunggu keputusan tim:\n${waiting || '• (tidak ada)'}\n\nMau saya ingatkan PIC-nya lewat WhatsApp?`
  }
  if (/prospek|lead|klien|client/i.test(question)) return `Riset prospek FMCG sedang berjalan: 14 dari 20 perusahaan sudah terverifikasi. Tiga yang paling menjanjikan:\n\n1. PT Sinar Pangan Lestari: distribusi ke 1.200 toko, masih memakai spreadsheet.\n2. CV Mitra Rasa Nusantara: sedang merekrut tim IT.\n3. PT Segar Alami Indonesia: baru membuka gudang kedua.\n\n(Data contoh dari mode mock.)`
  const intro = agent === 'ceo' ? 'Dari sisi strategi' : agent === 'default' ? 'Siap membantu' : 'Halo'
  return `${intro}, ${first}! Ini mode mock Naya, jadi jawaban saya contoh dan tidak memanggil Hermes.\n\nAnda bertanya: "${question.slice(0, 160)}"\n\nDi versi sungguhan saya bisa membaca Kanban dan merangkum tugas tim AI, riset web, dan menyusun draf (proposal, artikel, naskah video) sesuai Brand Bible.\n\nCoba tanya soal "tugas" atau "prospek" untuk melihat jawaban yang lebih panjang.`
}

on('POST', 'agents/:agent/chat', (context) => {
  const agent = context.params.agent!
  if (!context.me.can.chat.includes(agent)) return fail(403, `Anda tidak diizinkan chat dengan ${agent}.`)
  const messages = Array.isArray(context.body.messages) ? (context.body.messages as { role?: string; content?: string }[]) : []
  const question = [...messages].reverse().find((message) => message.role === 'user')?.content ?? ''
  const words = answer(agent, question, context.persona).split(/(?<=\s)/)
  const encoder = new TextEncoder()
  const event = (name: string, data: unknown) => encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
  const signal = context.signal
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
      const stopped = () => signal?.aborted ?? false
      signal?.addEventListener('abort', () => { try { controller.error(new DOMException('Aborted', 'AbortError')) } catch { /* already closed */ } })
      for (const label of TOOLS[agent] ?? []) {
        if (stopped()) return
        controller.enqueue(event('tool', { label }))
        await wait(700)
      }
      for (let index = 0; index < words.length; index += 3) {
        if (stopped()) return
        controller.enqueue(event('delta', { text: words.slice(index, index + 3).join('') }))
        await wait(35)
      }
      if (!stopped()) controller.close()
    },
  })
  return new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
})

/* ---------- Photos on cards and notes ---------- */

on('POST', 'media', (context) => {
  const dataUrl = text(context.body.dataUrl) ?? ''
  const type = /^data:image\/(png|jpeg|webp|gif);base64,/.exec(dataUrl)?.[1]
  if (!type) return fail(400, 'Gambar harus PNG, JPG, WebP, atau GIF.')
  const id = `${W.uuid()}.${type === 'jpeg' ? 'jpg' : type}`
  W.world.media.set(id, dataUrlBlob(dataUrl))
  return json({ id }, 201)
})
on('GET', 'media/:id', ({ params }) => {
  const stored = W.world.media.get(params.id!)
  if (stored) return file(stored, stored.type)
  return params.id === F.SAMPLE_IMAGE ? file(svgBlob(sketchSvg()), 'image/svg+xml') : fail(404, 'Gambar tidak ditemukan.')
})

/* ---------- Konten (blog, post, reels) ---------- */

const findVideo = (id: string) => {
  const video = W.world.videos.find((item) => item.id === id)
  if (!video) throw new W.HttpError(404, 'Konten tidak ditemukan.')
  return video
}
const lastFour = (value: string) => value.trim().slice(-4)

on('GET', 'videos', (context) => { sees(context, 'videos'); return json({ videos: [...W.world.videos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), fetchedAt: now() }) })
on('GET', 'videos/settings', (context) => { sees(context, 'videos'); return json(W.world.videoSettings) })
on('PUT', 'videos/settings', (context) => {
  sees(context, 'videos')
  const settings = W.world.videoSettings
  const body = context.body
  if (text(body.voiceProvider)) settings.voiceProvider = body.voiceProvider as VoiceProvider
  if (body.voiceGender === 'female' || body.voiceGender === 'male') settings.voiceGender = body.voiceGender
  for (const provider of ['google', 'elevenlabs', 'heygen'] as const) {
    const key = text(body[`${provider}ApiKey`])
    if (key) settings.keys[provider] = { configured: true, hint: lastFour(key) }
  }
  const instagram = text(body.instagramAccessToken)
  if (instagram) settings.instagram = { ...settings.instagram, connected: true, account: 'digdaya.studio', hint: lastFour(instagram) }
  const facebook = text(body.facebookPageToken)
  if (facebook) settings.facebook = { ...settings.facebook, connected: true, account: 'Digdaya Studio', hint: lastFour(facebook) }
  const password = text(body.wordpressAppPassword)
  if (password) {
    const url = (text(body.wordpressUrl) ?? '').replace(/\/+$/, '')
    if (!/^https:\/\//.test(url)) return fail(400, 'Alamat situs WordPress harus diawali https://')
    settings.wordpress = { ...settings.wordpress, connected: true, url, username: text(body.wordpressUsername) ?? null, account: new URL(url).hostname, hint: lastFour(password) }
  }
  if (body.wordpressPostStatus === 'draft' || body.wordpressPostStatus === 'publish') settings.wordpress.postStatus = body.wordpressPostStatus
  for (const platform of ['instagram', 'facebook', 'wordpress'] as const) if (typeof body[`${platform}AutoPost`] === 'boolean') settings[platform].autoPost = body[`${platform}AutoPost`] as boolean
  settings.updatedAt = now()
  settings.updatedBy = context.persona.name
  return json(settings)
})
for (const platform of ['instagram', 'facebook', 'wordpress'] as const) {
  on('DELETE', `videos/settings/${platform}`, (context) => {
    sees(context, 'videos')
    const settings = W.world.videoSettings
    Object.assign(settings[platform], { connected: false, account: null, hint: null, autoPost: false }, platform === 'wordpress' ? { url: null, username: null } : {})
    return json(settings)
  })
}
on('DELETE', 'videos/settings/keys/:provider', (context) => {
  sees(context, 'videos')
  const provider = context.params.provider as Exclude<VoiceProvider, 'edge'>
  if (!(provider in W.world.videoSettings.keys)) return fail(404, 'Penyedia suara tidak dikenal.')
  W.world.videoSettings.keys[provider] = { configured: false, hint: null }
  return json(W.world.videoSettings)
})
on('POST', 'videos', (context) => {
  sees(context, 'videos')
  const kind = text(context.body.kind) as Video['kind'] | undefined
  const topic = text(context.body.topic)?.trim()
  if (!kind || !['blog', 'post', 'reel'].includes(kind)) return fail(400, 'Jenis konten tidak dikenal.')
  if (!topic) return fail(400, 'Topik wajib diisi.')
  const created = W.createVideo({ kind, topic, durationSec: Number(context.body.durationSec) || undefined, voiceover: context.body.voiceover !== false, notes: text(context.body.notes) }, context.persona)
  return json({ id: created.id }, 201)
})
on('GET', 'videos/:id/file', async (context) => {
  sees(context, 'videos')
  const video = findVideo(context.params.id!)
  if (video.status !== 'done') return fail(404, 'File belum ada.')
  const title = video.title ?? video.topic
  if (video.kind === 'reel') {
    try { const blob = await reelBlob(video.id, title); return file(blob, blob.type) } catch (error) { return fail(500, (error as Error).message) }
  }
  const [width, height] = video.kind === 'blog' ? [1200, 630] : [1080, 1350]
  return file(svgBlob(posterSvg({ width, height, label: video.kind === 'blog' ? 'Blog Digdaya' : 'Digdaya', title, footer: 'digdaya.test · konten contoh mode mock', seed: video.id })), 'image/svg+xml')
})
for (const platform of ['instagram', 'facebook', 'wordpress'] as const) {
  on('POST', `videos/:id/${platform}`, (context) => {
    sees(context, 'videos')
    const video = findVideo(context.params.id!)
    const name = platform === 'wordpress' ? 'WordPress' : platform === 'instagram' ? 'Instagram' : 'Facebook'
    if ((platform === 'wordpress') !== (video.kind === 'blog')) return fail(400, `Konten ini tidak bisa dikirim ke ${name}.`)
    if (video.status !== 'done') return fail(409, 'Konten belum selesai dibuat.')
    if (!W.world.videoSettings[platform as Platform].connected) return fail(409, `Hubungkan ${name} dulu di pengaturan di atas.`)
    W.publish(video, platform)
    return ok()
  })
}
on('DELETE', 'videos/:id', (context) => {
  sees(context, 'videos')
  W.world.videos = W.world.videos.filter((video) => video.id !== context.params.id)
  return ok()
})

/* ---------- Cek Laku ---------- */

const findIdea = (context: Context) => {
  sees(context, 'ideas')
  const check = W.world.ideas.find((item) => item.id === context.params.id)
  if (!check) throw new W.HttpError(404, 'Cek tidak ditemukan.')
  return check
}
on('GET', 'ideas', (context) => { sees(context, 'ideas'); return json({ checks: W.world.ideas.map((check) => omit(check, ['summary', 'criteria', 'advisors', 'report', 'startedAt', 'finishedAt'])), fetchedAt: now() }) })
on('POST', 'ideas', (context) => {
  sees(context, 'ideas')
  const input = checked(nayaIdeaSchema, context.body)
  const check = { id: W.uuid(), ...input, status: 'queued' as const, error: null, score: null, criteria: [], summary: null, advisors: [], report: null, createdAt: now(), startedAt: null, finishedAt: null, createdBy: context.persona.name }
  W.world.ideas.unshift(check)
  W.runIdea(W.world.ideas[0]!)
  return json({ id: check.id }, 201)
})
on('GET', 'ideas/:id', (context) => json(findIdea(context)))
on('POST', 'ideas/:id/retry', (context) => {
  const check = findIdea(context)
  if (check.status === 'queued' || check.status === 'running') throw new W.HttpError(409, 'Cek ini masih berjalan.')
  W.runIdea(check)
  return ok()
})
on('DELETE', 'ideas/:id', (context) => {
  const check = findIdea(context)
  if (check.status === 'running') throw new W.HttpError(409, 'Cek sedang berjalan; hapus setelah selesai.')
  W.world.ideas = W.world.ideas.filter((item) => item !== check)
  return ok()
})

/* ---------- Job Analyzer ---------- */

/** A body checked like apps/api parseWith: the schema's result, or a 400 "path: message; path: message". */
function checked<T>(schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } }, body: unknown): T {
  const result = schema.safeParse(body)
  if (!result.success) throw new W.HttpError(400, result.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '))
  return result.data
}

const findJob = (id: string) => {
  const job = W.world.jobs.find((item) => item.id === id)
  if (!job) throw new W.HttpError(404, 'Analisis tidak ditemukan.')
  return job
}
const summaryOf = (job: Job) => omit(job, ['pageText', 'fields', 'extra', 'imageSections', 'result', 'analysis', 'proposalText', 'externalId'])

on('GET', 'jobs', (context) => { sees(context, 'jobs'); return json({ jobs: W.world.jobs.map(summaryOf), fetchedAt: now() }) })
on('GET', 'jobs/settings', (context) => { sees(context, 'jobs'); return json(W.world.jobSettings) })
on('PUT', 'jobs/settings', (context) => {
  sees(context, 'jobs')
  Object.assign(W.world.jobSettings, { profile: text(context.body.profile) ?? W.world.jobSettings.profile, proposalRules: text(context.body.proposalRules) ?? W.world.jobSettings.proposalRules, updatedAt: now(), updatedBy: context.persona.name })
  return json(W.world.jobSettings)
})
/** Every row in full, as the API's export: nulls included, no `createdBy` or `imageSections`; `externalId` null for a job made here. */
on('GET', 'jobs/export', (context) => { sees(context, 'jobs'); return json({ exportedAt: now(), proposals: W.world.jobs.map((job) => omit(job, ['createdBy', 'imageSections'])) }) })
/** Checked with nayaJobImportSchema like the API: a `null` (format, title, score…) or an empty id is a 400, and so are over 1000 records. */
on('POST', 'jobs/import', (context) => {
  sees(context, 'jobs')
  return json({ saved: W.importJobs(checked(nayaJobImportSchema, context.body).proposals, context.persona) })
})
/** Checked with nayaJobSchema: field lengths (50, 100, 300…), a link without http(s)://, and "at least one input". */
on('POST', 'jobs', (context) => {
  sees(context, 'jobs')
  const input = checked(nayaJobSchema, context.body)
  const job = W.createJob({ ...input, fields: input.fields as Job['fields'], images: input.images as { section: Section; dataUrl: string }[] }, context.persona)
  return json({ id: job.id }, 201)
})
on('GET', 'jobs/:id', (context) => { sees(context, 'jobs'); return json(findJob(context.params.id!)) })
on('GET', 'jobs/:id/images/:section', (context) => {
  sees(context, 'jobs')
  const job = findJob(context.params.id!)
  const section = context.params.section!
  const uploaded = W.world.jobImages.get(`${job.id}:${section}`)
  if (uploaded) return file(uploaded, uploaded.type)
  return job.imageSections.includes(section as Section) ? file(svgBlob(screenshotSvg(section, job.title ?? 'Job')), 'image/svg+xml') : fail(404, 'Screenshot tidak ada.')
})
/** As the API: `{ ok: true }` (not the job), and today's date for a status other than Draft sent without one. */
on('PUT', 'jobs/:id', (context) => {
  sees(context, 'jobs')
  const job = findJob(context.params.id!)
  W.updateJob(job, checked(nayaJobUpdateSchema, context.body))
  return ok()
})
on('POST', 'jobs/:id/retry', (context) => {
  sees(context, 'jobs')
  W.retryJob(findJob(context.params.id!))
  return ok()
})
on('DELETE', 'jobs/:id', (context) => {
  sees(context, 'jobs')
  W.world.jobs = W.world.jobs.filter((job) => job.id !== context.params.id)
  return ok()
})

/* ---------- Job Radar (same roles as Job Analyzer) ---------- */

on('GET', 'radar', (context) => { sees(context, 'radar'); return json(W.radarList(W.radarQuery(context.query))) })
on('POST', 'radar/refresh', (context) => {
  sees(context, 'radar')
  const result = W.refreshRadar()
  if (result.status === 429) return new Response(JSON.stringify(result.body), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': String(result.body.retryAfterSeconds) } })
  return json(result.body)
})
on('PUT', 'radar/:id/mark', (context) => {
  sees(context, 'radar')
  // Checked with the API's own schema and 400 text (parseWith): "path: message; path: message".
  const result = nayaRadarMarkSchema.safeParse(context.body)
  if (!result.success) throw new W.HttpError(400, result.error.issues.map((issue) => `${issue.path.map(String).join('.') || 'body'}: ${issue.message}`).join('; '))
  return json(W.markRadar(context.params.id!, result.data, context.persona))
})

/* ---------- Brand Bible ---------- */

const EDITORS = ['Owner', 'Admin', 'PM']
const MAX_BRANDS = 50
/**
 * The body checked like the API does (apps/api parseWith + nayaBrandSchema): same schema, same trimming, and the
 * same 400 text, "path: message; path: message" with zod's own (English) messages, so the page's Indonesian
 * rewording of them can be reviewed in mock mode.
 */
function brandInput(body: Body): BrandInput {
  const result = nayaBrandSchema.safeParse(body)
  if (!result.success) throw new W.HttpError(400, result.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '))
  return inputOf(result.data)
}
/** Default first, like the API's list. */
const listed = () => [...W.world.brands].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).map(W.withScores)
const editable = (context: Context) => {
  sees(context, 'brands')
  if (!EDITORS.includes(context.persona.role)) throw new W.HttpError(403, 'Peran Anda hanya bisa membaca Brand Bible.')
}
const findBrand = (id: string) => {
  const brand = W.world.brands.find((item) => item.id === id)
  if (!brand) throw new W.HttpError(404, 'Brand tidak ditemukan.')
  return brand
}
function saveBrand(brand: W.BrandRecord, persona: F.Persona) {
  if (brand.isDefault) for (const other of W.world.brands) if (other.id !== brand.id) other.isDefault = false
  brand.updatedAt = now()
  brand.updatedBy = persona.name
  return W.withScores(brand)
}

on('GET', 'brands', (context) => { sees(context, 'brands'); return json({ brands: listed(), canEdit: EDITORS.includes(context.persona.role) }) })
on('POST', 'brands', (context) => {
  editable(context)
  if (W.world.brands.length >= MAX_BRANDS) throw new W.HttpError(409, `Maksimal ${MAX_BRANDS} brand per workspace.`)
  const brand: W.BrandRecord = { ...brandInput(context.body), id: W.uuid(), updatedAt: null, updatedBy: null }
  W.world.brands.push(brand)
  return json(saveBrand(brand, context.persona), 201)
})
on('PUT', 'brands/:id', (context) => {
  editable(context)
  const brand = Object.assign(findBrand(context.params.id!), brandInput(context.body))
  return json(saveBrand(brand, context.persona))
})
on('DELETE', 'brands/:id', (context) => {
  editable(context)
  findBrand(context.params.id!)
  W.world.brands = W.world.brands.filter((brand) => brand.id !== context.params.id)
  return ok()
})
on('GET', 'brands/:id/prompt', (context) => { sees(context, 'brands'); return json({ prompt: nayaBrandPrompt(findBrand(context.params.id!) as unknown as NayaBrandInput) }) })

/* ---------- Entry ---------- */

export interface MockRequest { method: string; url: URL; headers: Headers; body: string | null; signal: AbortSignal | null }

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Never answers; rejects like fetch when the caller aborts. */
const hang = (signal: AbortSignal | null) => new Promise<never>((_, reject) => {
  signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
})

/** Scenario "Data basi": each read works for its first seconds (StrictMode asks twice), then fails. */
const firstRead = new Map<string, number>()
const STALE_AFTER_MS = 5_000
const SETTINGS_DOWN_MS = 8_000

/**
 * The review scenarios that break the API on purpose (mock/scenario.ts). `me` always answers, or the
 * app would show the sign-in screen instead of the state under review.
 */
async function scenarioFailure(method: string, route: string, signal: AbortSignal | null): Promise<Response | null> {
  if (route === 'me') return null
  // Like an unreachable API: fetch itself rejects (the app reads it as "API daily tidak bisa dihubungi").
  if (SCENARIO === 'gagal') throw new TypeError('Failed to fetch')
  if (method !== 'GET') return null
  if (SCENARIO === 'memuat') return hang(signal)
  // "Sebagian gagal": Konten's settings cannot be read for the first seconds, so the panel's error and
  // "Coba lagi" can be reviewed while the list works; a retry after that succeeds.
  if (SCENARIO === 'sebagian' && route === 'videos/settings') {
    const first = firstRead.get(route) ?? Date.now()
    firstRead.set(route, first)
    if (Date.now() - first < SETTINGS_DOWN_MS) return fail(503, 'Mock: pengaturan konten sementara tidak terbaca (skenario Sebagian gagal).')
  }
  if (SCENARIO === 'basi') {
    const first = firstRead.get(route) ?? Date.now()
    firstRead.set(route, first)
    if (Date.now() - first > STALE_AFTER_MS) return fail(503, 'Mock: penyegaran gagal (skenario Data basi).')
  }
  return null
}

export async function handle(request: MockRequest): Promise<Response> {
  await pause(120 + Math.random() * 230)
  if (!frozen()) W.advance()
  const path = request.url.pathname.replace(/^\/__mock\//, '').replace(/\/+$/, '')
  if (path === 'auth/link/redeem' && request.method === 'POST') {
    let code = ''
    try { code = (JSON.parse(request.body || '{}') as { code?: string }).code ?? '' } catch { /* not JSON */ }
    return code in F.PERSONAS ? json({ token: `mock-${code}` }) : fail(400, 'Kode masuk tidak dikenal.')
  }
  if (!path.startsWith('naya/')) return fail(404, `Mock tidak punya /${path}.`)
  const persona = W.personaOf(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null)
  if (!persona) return fail(401, 'Belum masuk.')
  const route = path.slice('naya/'.length)
  const broken = await scenarioFailure(request.method, route, request.signal)
  if (broken) return broken
  for (const candidate of routes) {
    if (candidate.method !== request.method) continue
    const match = candidate.pattern.exec(route)
    if (!match) continue
    const params = Object.fromEntries(candidate.keys.map((key, index) => [key, decodeURIComponent(match[index + 1]!)]))
    let body: Body = {}
    try { body = request.body ? JSON.parse(request.body) as Body : {} } catch { return fail(400, 'Body bukan JSON.') }
    try {
      return await candidate.handler({ params, query: request.url.searchParams, body, persona, me: W.meOf(persona), signal: request.signal })
    } catch (error) {
      if (error instanceof W.HttpError) return fail(error.status, error.message)
      console.error('[naya mock]', error)
      return fail(500, `Mock error: ${(error as Error).message}`)
    }
  }
  return fail(404, `Mock belum punya ${request.method} /${path}.`)
}
