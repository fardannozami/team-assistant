// The mock's in-memory world: the dummy data plus what people do to it in this tab (instructions,
// checklist decisions, new content, jobs, brands). Work "happens" on timers that run when the next
// request comes in, so cards, content and jobs move on by themselves while the pages poll.
// Reloading the page starts over from fixtures.ts.

import { NAYA_JOB_FIELDS, NAYA_PROPOSAL_STATUSES, nayaBrandCompleteness, nayaBrandGaps, nayaBrandMarker, nayaNextStep, type NayaBrandInput, type nayaJobImportSchema } from '@repo/shared'
import { rosterAgent } from '@repo/shared/naya-roster'
import type { Me } from '../src/access.ts'
import type { Brand } from '../src/pages/brands/brand-model.ts'
import type { Job, Section } from '../src/pages/jobs/job-model.ts'
import type { Platform, Video } from '../src/pages/videos/video-model.ts'
import type { CardSummary, Checklist, ChecklistItem, ChecklistStatus, InboxEntry, Member, NayaPool, NextPlan, TeamPresence } from '../src/types.ts'
import * as F from './fixtures.ts'
import { dataUrlBlob } from './media.ts'
import { SCENARIO } from './scenario.ts'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const iso = () => new Date().toISOString()
export const uuid = () => crypto.randomUUID()

/* ---------- Who is asking ---------- */

const STAFF = ['Owner', 'Admin', 'PM']
const ADMINS = ['Owner', 'Admin']

export function personaOf(token: string | null): F.Persona | null {
  const key = token?.startsWith('mock-') ? token.slice(5) : ''
  return key in F.PERSONAS ? F.PERSONAS[key as F.PersonaKey] : null
}

export function meOf(persona: F.Persona): Me {
  const staff = STAFF.includes(persona.role)
  const admin = ADMINS.includes(persona.role)
  // Arsipkan/Pulihkan (Owner, Admin, PM) and Hapus (Owner, Admin) come from the API too; Me (access.ts) does not type them.
  const can = {
    instruct: staff, review: staff, comment: true, manageAgents: admin, archive: staff, delete: admin,
    chat: F.NAYA_AGENTS.filter((agent) => agent.hasKey && agent.chatRoles.includes(persona.role)).map((agent) => agent.profile),
    see: { allTasks: staff, agents: staff, calendar: staff, usage: staff, videos: admin, jobs: staff, radar: staff, ideas: staff, brands: staff },
  }
  return {
    user: { id: persona.id, name: persona.name, email: persona.email, role: persona.role, employeeId: persona.employeeId, lead: persona.lead },
    can,
    agents: F.NAYA_AGENTS,
    hermes: true,
  }
}

const poolOf = (employeeId: string | null) => F.PEOPLE.find((person) => person.id === employeeId)?.pool ?? null

/* ---------- State ---------- */

/** The review scenario (mock/scenario.ts) decides the starting data: none at all, or extra cards. */
const seeded = <T>(make: () => T[]): T[] => (SCENARIO === 'kosong' ? [] : make())

export const world = {
  tasks: seeded(() => (SCENARIO === 'ramai' ? [...F.initialTasks(), ...F.crowdTasks(), ...F.crowdArchived()] : F.initialTasks())),
  videos: seeded(F.initialVideos),
  jobs: seeded(F.initialJobs),
  // Job Radar: the openings every workspace shares, and this workspace's marks on them (one per opening).
  radarJobs: seeded(() => [...F.initialRadarJobs(), ...(SCENARIO === 'ramai' ? F.crowdRadarJobs() : [])]),
  radarMarks: new Map<string, F.RadarMarkFixture>(SCENARIO === 'kosong' ? [] : F.initialRadarMarks()),
  ideas: seeded(F.initialIdeas),
  // "Ramai" adds twelve brands (fifteen in all, long names included) for the Panduan Brand rail and picker.
  brands: seeded(() => [...F.BRANDS, ...(SCENARIO === 'ramai' ? F.crowdBrands() : [])].map((brand) => ({ ...brand }))),
  // "Sebagian gagal" also shows Konten with Instagram not postable by the server (API_PUBLIC_URL unset).
  videoSettings: SCENARIO === 'sebagian' ? { ...structuredClone(F.VIDEO_SETTINGS), instagram: { ...F.VIDEO_SETTINGS.instagram, available: false } } : structuredClone(F.VIDEO_SETTINGS),
  jobSettings: { ...F.JOB_SETTINGS },
  media: new Map<string, Blob>(),
  jobImages: new Map<string, Blob>(),
  /** Who approved a card ("Raka Pratama (Owner)"): Hermes keeps it in the card's result (kanban-write.ts approve). */
  approvals: new Map<string, string>(),
}

/** A person as the bridge writes them into Hermes, "Name (Role)" (kanban-write.ts author); agents go by their code. */
export const who = (persona: Pick<F.Persona, 'name' | 'role'>) => `${persona.name}${persona.role ? ` (${persona.role})` : ''}`
let sequence = 0
const next = () => ++sequence

/* ---------- Time passing ---------- */

const steps: { at: number; run: () => void }[] = []
function later(ms: number, run: () => void) {
  steps.push({ at: Date.now() + ms, run })
}
/** Runs whatever was due by now, oldest first. */
export function advance(now = Date.now()) {
  steps.sort((a, b) => a.at - b.at)
  while (steps.length && steps[0]!.at <= now) steps.shift()!.run()
}

/* ---------- Team members ---------- */

const PRESENCE_RANK: Record<TeamPresence, number> = { standby: 0, working: 1, absent: 2, resting: 3 }
const inReview = () => world.tasks.filter((task) => task.status === 'review')

export function members(): Member[] {
  const load = new Map<string, number>()
  for (const task of inReview()) for (const row of task.items) if (row.status === 'in_progress' && row.picEmployeeId) load.set(row.picEmployeeId, (load.get(row.picEmployeeId) ?? 0) + 1)
  return F.PEOPLE.map((person) => ({ id: person.id, name: person.name, team: person.team, lead: person.lead, pool: person.pool, presence: person.presence, userId: person.userId, load: load.get(person.id) ?? 0 }))
}

function mostAvailable(pool: NayaPool): Member | undefined {
  return members()
    .filter((member) => member.pool === pool && member.presence !== 'resting')
    .sort((a, b) => PRESENCE_RANK[a.presence] - PRESENCE_RANK[b.presence] || a.load - b.load || a.name.localeCompare(b.name))[0]
}

export const nameOf = (employeeId: string | null) => F.PEOPLE.find((person) => person.id === employeeId)?.name ?? null

/* ---------- Kanban cards: who sees what, checklist, inbox ---------- */

export type TaskRecord = F.TaskRecord
export const keyOf = (task: Pick<TaskRecord, 'board' | 'id'>) => `${task.board}:${task.id}`
export const findTask = (id: string, board?: string | null) => world.tasks.find((task) => task.id === id && task.board === (board || 'default'))

/** The cards someone without the "allTasks" view may open (null: everything), as the API decides. */
export function visibleKeys(persona: F.Persona): Set<string> | null {
  if (STAFF.includes(persona.role)) return null
  const me = persona.employeeId
  const pool = poolOf(me)
  const keys = new Set<string>()
  for (const task of world.tasks) {
    const own = task.pic === me || task.nextPic === me || (!!pool && task.picGroup === pool) || (!!persona.lead && task.nextStep === persona.lead && !task.continuedTo)
    const items = task.items.filter((row) => row.picEmployeeId === me)
    if (own || items.length) keys.add(keyOf(task))
    for (const row of items) if (row.sourceTaskId) keys.add(`${task.board}:${row.sourceTaskId}`)
  }
  return keys
}

const planned = (task: TaskRecord) => (task.status === 'review' || task.status === 'done') && !task.continuesFrom && !task.continuedTo
const stepOf = (task: TaskRecord) => task.nextStep ?? nayaNextStep({ title: task.title, assignee: task.assignee ?? null })

function nextPlan(task: TaskRecord): NextPlan {
  const step = stepOf(task)
  if (step === 'none') return { step, pic: null, suggested: null }
  const person = task.nextPic ? members().find((member) => member.id === task.nextPic) : mostAvailable(step)
  return { step, pic: task.nextPic, suggested: person ? { id: person.id, name: person.name, presence: person.presence } : null }
}

function newItem(task: TaskRecord, title: string, sourceTaskId: string | null): ChecklistItem {
  const now = iso()
  const agent = sourceTaskId ? (findTask(sourceTaskId, task.board)?.assignee ?? null) : (task.assignee ?? null)
  return { id: `ci-m${next()}`, title, agent, sourceTaskId, picEmployeeId: task.picGroup ? null : task.pic, status: 'in_progress', note: null, version: 1, decidedAt: null, handedAt: now, updatedAt: now }
}

/** A card in review gets its items the first time anyone looks (each subtask's result, then its own). */
function seedItems(task: TaskRecord) {
  if (task.status !== 'review' || task.items.length) return
  const children = task.children.map((id) => findTask(id, task.board)).filter((child): child is TaskRecord => !!child)
  task.items = [...children.map((child) => newItem(task, child.title, child.id)), newItem(task, children.length ? `Hasil akhir: ${task.title}` : task.title, null)]
}

export function checklistOf(task: TaskRecord): Checklist {
  seedItems(task)
  return {
    status: task.status, pic: task.pic, pool: task.picPool, group: task.picGroup,
    continuesFrom: task.continuesFrom, continuedTo: task.continuedTo, continuedStep: task.continuedStep,
    next: planned(task) ? nextPlan(task) : null,
    items: task.items,
  }
}

/** Like the API: an archived card has no summary (no PIC chip, no progress, no next step on the board). */
export function cardSummaries(): (CardSummary & { pool: NayaPool | null })[] {
  return world.tasks.filter((task) => task.status !== 'archived').map((task) => {
    seedItems(task)
    return {
      board: task.board, taskId: task.id, pic: task.pic, picName: nameOf(task.pic), pool: task.picPool, group: task.picGroup,
      next: task.status === 'review' && planned(task) ? nextPlan(task) : null,
      done: task.items.filter((row) => row.status === 'done').length, total: task.items.length,
    }
  })
}

const STALE_MS = 48 * 60 * 60 * 1000

/** Tugas Saya: cards in review with items waiting on this person (or on anyone who reviews). */
export function inbox(persona: F.Persona): InboxEntry[] {
  const me = persona.employeeId
  const canReview = STAFF.includes(persona.role)
  const myPool = poolOf(me)
  const entries: InboxEntry[] = []
  for (const task of inReview()) {
    seedItems(task)
    const mine = (pic: string | null) => pic === me || (!pic && (task.picGroup ? task.picGroup === myPool : canReview))
    const waiting = task.items.length ? task.items.filter((row) => row.status === 'in_progress' && mine(row.picEmployeeId)) : mine(task.pic) ? [] : null
    if (waiting === null || (task.items.length && !waiting.length)) continue
    const since = waiting.length ? Math.min(...waiting.map((row) => Date.parse(row.handedAt ?? row.updatedAt))) : null
    entries.push({ id: task.id, board: task.board, title: task.title, assignee: task.assignee ?? null, pending: waiting.length, total: task.items.length, waitingSince: since === null ? null : new Date(since).toISOString(), stale: since !== null && Date.now() - since > STALE_MS })
  }
  return entries.sort((a, b) => Number(b.stale) - Number(a.stale) || (a.waitingSince ?? '').localeCompare(b.waitingSince ?? ''))
}

/* ---------- Kanban work: instruct, hand over, decide, continue ---------- */

const AGENT_BY_WORD: [RegExp, string][] = [
  [/riset|prospek|research|kompetitor/i, 'naya-1a'], [/hook|email|outreach/i, 'naya-1c'], [/proposal|pitch|deck/i, 'naya-2a'],
  [/prd|transkrip|backlog|user stor/i, 'naya-2b'], [/laporan|report|status proyek/i, 'naya-2c'], [/desain|design|ui|ux|wireframe|landing/i, 'naya-3a'],
  [/copy|microcopy|token/i, 'naya-3b'], [/tren|trend/i, 'naya-4a'], [/studi kasus|case study|portofolio/i, 'naya-5a'],
  [/artikel|blog|seo/i, 'naya-5b'], [/video|reels|naskah/i, 'naya-5c'], [/instagram|konten|post|visual/i, 'naya-5d'],
]
const pickAgent = (title: string) => AGENT_BY_WORD.find(([pattern]) => pattern.test(title))?.[1] ?? 'claude'
const agentLabel = (code: string | undefined) => (code && rosterAgent(code)?.name) || code || 'agent'

function resultFor(task: TaskRecord, version: number): string {
  const feedback = task.items.filter((row) => row.note).map((row) => `- ${row.title}: ${row.note}`).join('\n')
  return `## Ringkasan
Draf **${task.title}** dari ${agentLabel(task.assignee)} (mode mock: isi ini contoh, bukan hasil AI sungguhan).
${version > 1 ? `\n## Perubahan di versi ${version}\n${feedback || '- Menindaklanjuti feedback reviewer.'}\n` : ''}
## Poin utama
- Kebutuhan inti dirangkum dari instruksi dan Brand Bible.
- Asumsi yang perlu dicek reviewer ditandai **tebal**.
- Langkah berikutnya diusulkan di tabel bawah.

## Rencana kerja
| Langkah | Pemilik | Target |
|---|---|---|
| Validasi asumsi dengan klien | PIC kartu | 2 hari |
| Susun versi final | ${agentLabel(task.assignee)} | 1 hari |
| Serah terima ke tim | Sales/PM | 1 hari |`
}

const countTables = (markdown: string) => (markdown.match(/^\|\s*:?-{3,}/gm) ?? []).length

function handOver(task: TaskRecord) {
  if (task.status !== 'running') return
  const version = Math.max(1, ...task.items.map((row) => row.version))
  const now = iso()
  task.status = 'review'
  task.result = resultFor(task, version)
  task.exportInfo = { tables: countTables(task.result), slides: 0 }
  if (!task.pic && !task.picGroup) task.pic = mostAvailable(task.picPool ?? 'review')?.id ?? null
  if (task.items.length) for (const row of task.items) { if (row.status === 'in_progress') { row.handedAt = now; row.updatedAt = now } }
  else seedItems(task)
  task.comments.push({ author: task.assignee ?? 'naya', body: version > 1 ? `Versi ${version} siap direview.` : 'Hasil siap direview.', createdAt: now })
}

/** Queue → the agent starts → hands over for review. */
function work(task: TaskRecord, startIn: number, reviewIn: number) {
  later(startIn, () => {
    if (!['triage', 'todo', 'ready', 'scheduled'].includes(task.status)) return
    task.status = 'running'
    task.startedAt = iso()
    task.assignee ??= pickAgent(task.title)
    task.lastError = undefined
    task.comments.push({ author: task.assignee, body: 'Mulai mengerjakan.', createdAt: iso() })
  })
  later(reviewIn, () => handOver(task))
}

export function instruct(input: { title: string; body?: string; pic?: string; next?: 'design' | 'development' | 'none'; board?: string; brandId?: string }, persona: F.Persona) {
  const board = input.board || 'default'
  const brand = input.brandId ? world.brands.find((item) => item.id === input.brandId) : undefined
  if (input.brandId && !brand) throw new HttpError(400, 'Brand tidak dikenal.')
  const group = input.pic === 'all:design' ? 'design' : input.pic === 'all:development' ? 'development' : null
  const pic = !input.pic || input.pic === 'auto' || group ? null : input.pic
  if (pic && !F.PEOPLE.some((person) => person.id === pic)) throw new HttpError(400, 'PIC tidak dikenal.')
  const created = F.task({
    id: `t_${300 + next()}`, board, title: input.title.trim(), status: 'triage', createdAt: iso(), createdBy: persona.name,
    body: [input.body?.trim(), brand && nayaBrandMarker(brand)].filter(Boolean).join('\n\n'),
    pic, picGroup: group, picPool: group ?? poolOf(pic) ?? 'review', nextStep: input.next ?? null,
  })
  world.tasks.unshift(created)
  work(created, 6_000, 22_000)
  return { id: created.id, board }
}

type Outcome = 'wait' | 'approve' | 'changes' | 'reject'
function cardOutcome(statuses: ChecklistStatus[]): Outcome {
  if (!statuses.length || statuses.includes('in_progress')) return 'wait'
  if (statuses.includes('rejected')) return 'reject'
  if (statuses.includes('feedback')) return 'changes'
  return 'approve'
}

export function decide(task: TaskRecord, itemId: string, status: ChecklistStatus, note: string | undefined, persona: F.Persona): Outcome {
  if (task.status !== 'review') throw new HttpError(409, 'Checklist hanya bisa diputuskan saat kartu menunggu review.')
  const row = task.items.find((item) => item.id === itemId)
  if (!row) throw new HttpError(404, 'Item checklist tidak dikenal.')
  const mine = row.picEmployeeId === persona.employeeId || (!row.picEmployeeId && !!task.picGroup && task.picGroup === poolOf(persona.employeeId))
  if (!mine && !STAFF.includes(persona.role)) throw new HttpError(403, 'Item ini milik PIC lain.')
  if ((status === 'feedback' || status === 'rejected') && !note?.trim()) throw new HttpError(400, 'Catatan wajib diisi untuk Feedback dan Ditolak.')
  const now = iso()
  Object.assign(row, { status, note: note?.trim() || null, decidedAt: status === 'in_progress' ? null : now, updatedAt: now })
  const outcome = cardOutcome(task.items.map((item) => item.status))
  if (outcome === 'wait') return outcome
  if (outcome === 'approve') {
    task.status = 'done'
    task.completedAt = now
    // Like the API: no comment, the approval goes to Hermes as the card's result ("Disetujui oleh …: …").
    world.approvals.set(task.id, who(persona))
    return outcome
  }
  const handoff = task.items
    .filter((item) => item.status === 'feedback' || item.status === 'rejected')
    .map((item) => `- ${item.status === 'rejected' ? 'Ditolak' : 'Feedback'} · ${item.title} (v${item.version}): ${item.note ?? ''}`)
    .join('\n')
  for (const item of task.items) if (item.status !== 'done') Object.assign(item, { status: 'in_progress', decidedAt: null, handedAt: null, updatedAt: now, version: item.version + 1 })
  if (outcome === 'changes') {
    task.status = 'running'
    task.comments.push({ author: who(persona), body: handoff, createdAt: now })
    later(15_000, () => handOver(task))
  } else {
    task.status = 'blocked'
    task.comments.push({ author: 'naya', body: `BLOCKED: [Ditolak oleh ${persona.name}] ${handoff}`, createdAt: now })
  }
  return outcome
}

export function review(task: TaskRecord, action: 'reject' | 'retry', note: string | undefined, persona: F.Persona) {
  if (task.status === 'archived') throw new HttpError(409, ARCHIVED)
  const now = iso()
  if (action === 'reject') {
    if (!note?.trim()) throw new HttpError(400, 'Alasan penolakan wajib diisi.')
    task.status = 'blocked'
    task.comments.push({ author: 'naya', body: `BLOCKED: [Ditolak oleh ${persona.name}] ${note.trim()}`, createdAt: now })
    return
  }
  if (note?.trim()) task.comments.push({ author: who(persona), body: note.trim(), createdAt: now })
  task.status = 'ready'
  task.lastError = undefined
  work(task, 4_000, 18_000)
}

export function setCardPic(task: TaskRecord, pic: string | null) {
  const group = pic === 'all:design' ? 'design' : pic === 'all:development' ? 'development' : null
  const person = group ? null : pic
  if (person && !F.PEOPLE.some((member) => member.id === person)) throw new HttpError(400, 'PIC tidak dikenal.')
  for (const row of task.items) if (row.status === 'in_progress' && row.picEmployeeId === task.pic) row.picEmployeeId = person
  task.pic = person
  task.picGroup = group
  if (group) task.picPool = group
}

export function setNext(task: TaskRecord, input: { step?: 'design' | 'development' | 'none'; pic: string | null }, persona: F.Persona) {
  const canPlan = STAFF.includes(persona.role)
  if (input.step && input.step !== stepOf(task) && !canPlan) throw new HttpError(403, 'Hanya Sales/PM atau Admin yang bisa mengganti tim berikutnya.')
  if (!canPlan && persona.lead !== stepOf(task)) throw new HttpError(403, 'Hanya lead tim tujuan yang bisa memilih anggotanya.')
  const step = input.step ?? stepOf(task)
  if (input.pic && poolOf(input.pic) !== step) throw new HttpError(400, 'Anggota itu bukan bagian dari tim tujuan.')
  task.nextStep = step
  task.nextPic = step === 'none' ? null : input.pic
}

export function continueCard(task: TaskRecord, step: 'design' | 'development', note: string | undefined, githubRepo: string | undefined, persona: F.Persona) {
  if (task.status !== 'done') throw new HttpError(409, 'Kartu bisa dilanjutkan setelah semua item checklist Selesai.')
  if (task.continuedTo) throw new HttpError(409, `Kartu ini sudah dilanjutkan (#${task.continuedTo}).`)
  const repo = step === 'development' && githubRepo ? (githubRepo === 'new' ? `digdaya/${task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '')}` : githubRepo) : null
  const extra = (note ? `\n\nCatatan dari reviewer: ${note}` : '') + (repo ? `\n\nRepo GitHub proyek ini: https://github.com/${repo}` : '')
  const created = F.task({
    id: `t_${300 + next()}`, board: task.board, status: 'todo', createdAt: iso(), createdBy: persona.name,
    title: (step === 'design' ? `Design requirement: ${task.title}` : `PRD & spesifikasi: ${task.title}`).slice(0, 200),
    assignee: step === 'design' ? 'naya-3a' : 'naya-2b',
    body: (step === 'design'
      ? 'Lanjutan dari hasil yang sudah direview dan disetujui Sales/PM. Susun design requirement untuk desainer: tujuan, pengguna, user flow, daftar layar dan state-nya, microcopy, dan kriteria selesai.'
      : 'Lanjutan dari hasil yang sudah direview dan disetujui Sales/PM. Susun PRD untuk developer: tujuan, fitur urut prioritas, user story dengan acceptance criteria, usulan endpoint API, dan backlog.') + extra,
    parents: [task.id], continuesFrom: task.id, picPool: step, pic: task.nextStep === step ? task.nextPic : null, nextStep: 'none',
  })
  world.tasks.unshift(created)
  task.children.push(created.id)
  task.continuedTo = created.id
  task.continuedStep = step
  work(created, 5_000, 20_000)
  return { id: created.id, board: task.board, step, githubRepo: repo }
}

/* ---------- Arsip: archive, restore, delete (the bridge's guards, kanban-write.ts) ---------- */

const ARCHIVED = 'Kartu ini sudah diarsipkan. Pulihkan dulu untuk mengubahnya.'
const RUNNING = 'Tunggu proses agent selesai sebelum mengarsipkan kartu ini.'
/** The statuses a restored card goes back to as they were; running comes back ready. */
const KEEP = ['triage', 'todo', 'ready', 'blocked', 'review', 'done']
const onBoard = (task: TaskRecord, ids: string[]) => ids.map((id) => findTask(id, task.board)).filter((card): card is TaskRecord => !!card)
/** Hermes: a card is ready once every card it waits on is done (or archived). */
const parentsDone = (task: TaskRecord) => onBoard(task, task.parents).every((parent) => parent.status === 'done' || parent.status === 'archived')

/**
 * Arsipkan: a split card takes its unfinished parts along (a card continuing a finished one does not). Refused
 * while any of them runs, or while a card outside them still waits on one (archiving it would start that card).
 */
export function archive(task: TaskRecord, note: string | undefined, persona: F.Persona) {
  if (task.status === 'archived') throw new HttpError(409, 'Kartu ini sudah diarsipkan.')
  const parts = task.continuesFrom ? [] : onBoard(task, task.parents).filter((part) => part.status !== 'done' && part.status !== 'archived')
  const set = [task, ...parts]
  if (set.some((card) => card.status === 'running')) throw new HttpError(409, RUNNING)
  for (const card of set) {
    const waiting = onBoard(card, card.children).find((child) => !set.includes(child) && child.status === 'todo')
    if (waiting) throw new HttpError(409, `"${waiting.title}" masih menunggu hasil ${card === task ? 'kartu ini' : `subtugas ${card.id}`}. Arsipkan "${waiting.title}" lebih dulu (subtugas yang belum selesai ikut diarsipkan), atau tunggu kartu ini selesai.`)
  }
  const now = iso()
  const along = parts.length ? ` Subtugas yang belum selesai ikut diarsipkan: ${parts.map((part) => part.id).join(', ')}.` : ''
  task.comments.push({ author: who(persona), body: `[Diarsipkan oleh ${who(persona)}]${note?.trim() ? ` ${note.trim()}` : ''}${along}`, createdAt: now })
  for (const card of set) Object.assign(card, { archivedFrom: card.status, status: 'archived', archivedAt: now, archivedBy: persona.name })
  return { ok: true as const, archivedIds: set.map((card) => card.id) }
}

/**
 * Pulihkan: the card and the parts archived with it go back to the status they had (running → ready; todo or
 * ready follow their parents). Refused when a card waiting on its result is still archived and it would go
 * back to work: restoring that card brings this one back.
 */
export function unarchive(task: TaskRecord, note: string | undefined, persona: F.Persona) {
  if (task.status !== 'archived') throw new HttpError(409, 'Kartu ini tidak sedang diarsipkan.')
  const along = onBoard(task, task.parents).filter((part) => part.status === 'archived' && part.archivedAt === task.archivedAt)
  const first = (card: TaskRecord) => (card.archivedFrom === 'running' ? 'ready' : KEEP.includes(card.archivedFrom ?? '') ? card.archivedFrom! : card.completedAt ? 'done' : 'ready')
  const plan = new Map([task, ...along].map((card) => [card, first(card)]))
  if (plan.get(task) !== 'done') {
    const waitsOnArchived = (card: TaskRecord) => onBoard(card, card.children).some((child) => child.status === 'archived')
    const waiting = onBoard(task, task.children).filter((child) => child.status === 'archived').sort((a, b) => Number(waitsOnArchived(a)) - Number(waitsOnArchived(b)))[0]
    if (waiting) throw new HttpError(409, `"${waiting.title}" yang menunggu hasil kartu ini masih diarsipkan. Pulihkan kartu itu; subtugasnya ikut kembali.`)
  }
  for (const [card, status] of plan) Object.assign(card, { status, archivedAt: undefined, archivedBy: undefined, archivedFrom: undefined })
  const now = iso()
  for (const [card, status] of plan) {
    if (status === 'todo' || status === 'ready') card.status = parentsDone(card) ? 'ready' : 'todo'
    plan.set(card, card.status)
    if (card.status === 'ready') work(card, 6_000, 22_000)
  }
  task.comments.push({ author: who(persona), body: `[Dipulihkan oleh ${who(persona)}]${note?.trim() ? ` ${note.trim()}` : ''}`, createdAt: now })
  for (const part of along) part.comments.push({ author: who(persona), body: `[Dipulihkan oleh ${who(persona)}] Ikut dipulihkan bersama ${task.id}.`, createdAt: now })
  const restored = [...plan].map(([card, status]) => ({ id: card.id, status }))
  return { ok: true as const, restoredIds: restored.map((card) => card.id), restored }
}

// The bridge's words (apps/hermes-bridge kanban-write.ts), so a refusal reads the same against the mock.
const STATUS_WORDS: Record<string, string> = {
  triage: 'Triase', todo: 'Antri', scheduled: 'Terjadwal', ready: 'Siap', running: 'Dikerjakan',
  blocked: 'Ditolak / tertahan', review: 'Menunggu review', done: 'Selesai', archived: 'Diarsipkan',
}
const NAMED = 3
const MAX_NAMED_TITLE = 80
function cardName(card: TaskRecord): string {
  const title = card.title.split(/\s+/).join(' ').trim()
  return `"${title.length > MAX_NAMED_TITLE ? `${title.slice(0, MAX_NAMED_TITLE - 1).trimEnd()}…` : title || card.id}"`
}
function stillUsedText(cards: TaskRecord[]): string {
  const advice = 'Selesaikan atau arsipkan kartu tersebut terlebih dulu.'
  if (cards.length === 1) return `Kartu tidak bisa dihapus karena masih dipakai oleh kartu aktif ${cardName(cards[0]!)} (#${cards[0]!.id}, ${STATUS_WORDS[cards[0]!.status] ?? cards[0]!.status}). ${advice}`
  const named = cards.slice(0, NAMED).map((card) => `${cardName(card)} #${card.id}`)
  const more = cards.length > NAMED ? ` dan ${cards.length - NAMED} lainnya` : ''
  return `Kartu tidak bisa dihapus karena masih dipakai oleh ${cards.length} kartu aktif (${named.join(', ')}${more}). ${advice}`
}

/**
 * Hapus, for good: an archived card, or a done one straight from Selesai (the bridge archives it first). Refused
 * (409, naming them) while a card that is not done or archived still waits on it: its continuation, or the split
 * card its result goes into. Cards that waited on it forget it; a continuation keeps `continuesFrom`, as daily does.
 */
export function removeCard(task: TaskRecord) {
  if (task.status !== 'archived' && task.status !== 'done') throw new HttpError(409, 'Arsipkan kartu ini dulu sebelum menghapusnya.')
  const waiting = world.tasks.filter((other) => other !== task && other.board === task.board && other.status !== 'done' && other.status !== 'archived'
    && (other.parents.includes(task.id) || other.id === task.continuedTo))
  if (waiting.length) throw new HttpError(409, stillUsedText(waiting))
  world.tasks.splice(world.tasks.indexOf(task), 1)
  world.approvals.delete(task.id)
  for (const other of world.tasks) {
    if (other.board !== task.board) continue
    other.parents = other.parents.filter((id) => id !== task.id)
    other.children = other.children.filter((id) => id !== task.id)
    if (other.continuedTo === task.id) Object.assign(other, { continuedTo: null, continuedStep: null })
  }
}

/* ---------- Konten ---------- */

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function createVideo(input: { kind: Video['kind']; topic: string; durationSec?: number; voiceover?: boolean; notes?: string }, persona: F.Persona): Video {
  const created = F.video({
    id: uuid(), kind: input.kind, topic: input.topic.trim(), status: 'queued', createdAt: iso(), createdBy: persona.name,
    durationSec: input.kind === 'reel' ? (input.durationSec ?? 30) : 0, voiceover: input.voiceover ?? true, notes: input.notes?.trim() || null,
  })
  world.videos.unshift(created)
  render(created, 3_000, created.kind === 'reel' ? 20_000 : 14_000)
  return created
}

function render(video: Video, startIn: number, doneIn: number) {
  later(startIn, () => {
    if (video.status !== 'queued') return
    video.status = 'running'
    video.startedAt = iso()
  })
  later(doneIn, () => finishVideo(video))
}

function finishVideo(video: Video) {
  if (video.status !== 'running') return
  const title = capitalize(video.topic)
  Object.assign(video, {
    status: 'done', finishedAt: iso(), title,
    caption: video.kind === 'blog' ? `Ringkasan: ${title}. Panduan singkat untuk pemilik usaha.` : `${title} ✨ Simpan post ini dan bagikan ke tim Anda!${video.kind === 'reel' ? ' #umkm #digdaya' : ''}`,
    body: video.kind === 'blog' ? `${F.BLOG_BODY}\n\n_(Artikel contoh dari mode mock untuk topik: ${video.topic})_` : null,
    hashtags: video.kind === 'post' ? '#umkm #bisnisdigital #digdaya' : null,
    fileBytes: video.kind === 'reel' ? 3_407_872 + video.durationSec * 40_000 : 205_000,
  })
  const settings = world.videoSettings
  const targets: Platform[] = video.kind === 'blog' ? ['wordpress'] : ['instagram', 'facebook']
  for (const platform of targets) if (settings[platform].connected && settings[platform].autoPost) publish(video, platform)
}

export function publish(video: Video, platform: Platform) {
  video[`${platform}Status`] = 'publishing'
  video[`${platform}Error`] = null
  later(8_000, () => {
    if (video[`${platform}Status`] !== 'publishing') return
    const slug = video.id.slice(0, 8)
    video[`${platform}Status`] = 'published'
    video[`${platform}PostedAt`] = iso()
    video[`${platform}Permalink`] = platform === 'wordpress' ? `${world.videoSettings.wordpress.url ?? 'https://blog.digdaya.test'}/?p=${slug}` : platform === 'instagram' ? `https://www.instagram.com/p/MOCK${slug}/` : `https://www.facebook.com/${slug}`
  })
}

/* ---------- Cek Laku ---------- */

export function runIdea(check: (typeof world.ideas)[number]) {
  Object.assign(check, { status: 'queued', error: null, startedAt: null, finishedAt: null })
  later(3_000, () => Object.assign(check, { status: 'running', startedAt: iso() }))
  later(15_000, () => Object.assign(check, { status: 'done', ...F.IDEA_RESULT, finishedAt: iso() }))
}

/* ---------- Job Analyzer ---------- */

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)

export function createJob(input: { platform?: string; jobUrl?: string; pageText?: string; fields?: Job['fields']; extra?: string; goal?: number; images?: { section: Section; dataUrl: string }[] }, persona: F.Persona): Job {
  const fields = Object.fromEntries(Object.entries(input.fields ?? {}).filter(([, value]) => typeof value === 'string' && value.trim())) as Job['fields']
  if (!input.jobUrl?.trim() && !input.pageText?.trim() && !fields.title && !fields.desc && !input.images?.length) throw new HttpError(400, 'Isi link, teks halaman, judul/deskripsi, atau screenshot lowongan.')
  const id = uuid()
  for (const image of input.images ?? []) world.jobImages.set(`${id}:${image.section}`, dataUrlBlob(image.dataUrl))
  const job: Job = {
    id, platform: input.platform || 'Upwork', jobUrl: input.jobUrl?.trim() || null, status: 'queued', error: null, title: fields.title ?? null,
    score: null, decision: null, winChance: null, goal: input.goal ?? 2, proposalStatus: 'Draft', proposalFormat: null, sentDate: null, tag: null,
    createdAt: iso(), startedAt: null, finishedAt: null, createdBy: persona.name, pageText: input.pageText?.trim() || null, fields,
    extra: input.extra?.trim() || null, imageSections: (input.images ?? []).map((image) => image.section), result: null, analysis: null, proposalText: null, externalId: null,
  }
  world.jobs.unshift(job)
  analyze(job, 3_000, 15_000)
  return job
}

export function analyze(job: Job, startIn: number, doneIn: number) {
  later(startIn, () => {
    if (job.status !== 'queued') return
    job.status = 'running'
    job.startedAt = iso()
  })
  later(doneIn, () => finishJob(job))
}

function finishJob(job: Job) {
  if (job.status !== 'running') return
  const title = job.title || job.fields.title || (job.jobUrl ? `Lowongan dari ${new URL(job.jobUrl, 'https://x.test').hostname}` : 'Lowongan tanpa judul')
  const score = 52 + (hash(title) % 42)
  const decision = score >= 75 ? 'APPLY' : score >= 60 ? 'CONSIDER' : 'SKIP'
  const analyzed = F.jobFromSeed({ n: 900 + next(), title, score, decision, winChance: score >= 80 ? 'tinggi' : score >= 65 ? 'sedang' : 'rendah', goal: job.goal, createdDaysAgo: 0 })
  Object.assign(job, {
    status: 'done', error: null, title, score, decision, winChance: analyzed.winChance, finishedAt: iso(),
    result: analyzed.result, analysis: analyzed.analysis, proposalText: analyzed.proposalText, fields: { ...analyzed.fields, ...job.fields },
  })
}

/**
 * As the API's import (apps/api jobs.ts): the records (already checked against nayaJobImportSchema) become finished
 * analyses keyed on `externalId` = the record's id, so the same file twice updates them, while a file exported
 * here (whose ids are row ids, `externalId` null) would add copies, as it does there. No analysis, link or page
 * text comes with them, so "Analisis ulang" has nothing to read when the file had no fields either.
 */
export function importJobs(proposals: ReturnType<typeof nayaJobImportSchema.parse>['proposals'], persona: F.Persona): number {
  const text = (value: unknown, max: number) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null)
  let saved = 0
  for (const item of proposals) {
    const raw = (item.fields ?? {}) as Record<string, unknown>
    const fields = Object.fromEntries(NAYA_JOB_FIELDS.flatMap((key) => (typeof raw[key] === 'string' && raw[key] ? [[key, (raw[key] as string).slice(0, 20_000)]] : []))) as Job['fields']
    const created = item.createdAt && !Number.isNaN(Date.parse(item.createdAt)) ? new Date(item.createdAt).toISOString() : iso()
    const values = {
      platform: text(item.platform, 60) ?? 'Upwork', fields, extra: text(raw.extra, 5000), status: 'done' as const, title: text(item.title, 300) ?? fields.title ?? 'Untitled job',
      score: typeof item.score?.total === 'number' ? Math.max(0, Math.min(100, Math.round(item.score.total))) : null,
      result: {
        criteria: (item.score?.details ?? []).slice(0, 10).map((detail) => ({ name: detail.name.slice(0, 80), score: Math.round(detail.score), max: Math.round(detail.max) || 1, reason: (detail.reason ?? '').slice(0, 600) })),
        redFlags: (item.score?.redFlags ?? []).slice(0, 15).map((flag) => flag.slice(0, 300)), questions: [], imported: true,
      },
      proposalText: text(item.proposalText, 10_000),
      proposalStatus: ((NAYA_PROPOSAL_STATUSES as readonly string[]).includes(item.status ?? '') ? item.status : 'Draft') as Job['proposalStatus'],
      proposalFormat: text(item.format, 100),
      sentDate: typeof item.sentDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.sentDate) ? item.sentDate.slice(0, 10) : null,
      finishedAt: created,
    }
    const existing = world.jobs.find((job) => job.externalId === item.id)
    if (existing) Object.assign(existing, values)
    else {
      world.jobs.unshift({
        ...values, id: uuid(), externalId: item.id, createdBy: persona.name, createdAt: created, jobUrl: null, error: null, decision: null, winChance: null, goal: 2,
        tag: null, startedAt: null, pageText: null, imageSections: [], analysis: null,
      })
    }
    saved++
  }
  return saved
}

/** Like PUT /naya/jobs/:id: a status other than Draft without a date gets today's (UTC), unless the record has one. */
export function updateJob(job: Job, input: { proposalStatus?: Job['proposalStatus']; proposalFormat?: string | null; proposalText?: string | null; sentDate?: string | null; tag?: string | null }) {
  // The API reads the row's date as it was before this update: an emptied date stays empty.
  const before = job.sentDate
  if (input.proposalStatus) job.proposalStatus = input.proposalStatus
  if (input.proposalFormat !== undefined) job.proposalFormat = input.proposalFormat || null
  if (input.proposalText !== undefined) job.proposalText = input.proposalText || null
  if (input.tag !== undefined) job.tag = input.tag || null
  if (input.sentDate !== undefined) job.sentDate = input.sentDate
  if (input.proposalStatus && input.proposalStatus !== 'Draft' && !input.sentDate && !before) job.sentDate = iso().slice(0, 10)
}

/** Like POST /naya/jobs/:id/retry, with its two refusals. */
export function retryJob(job: Job) {
  if (job.status === 'queued' || job.status === 'running') throw new HttpError(409, 'Analisis ini masih berjalan.')
  if (job.externalId && !job.pageText && !job.jobUrl && !Object.keys(job.fields).length) throw new HttpError(409, 'Data impor ini tidak punya isi job untuk dianalisis ulang.')
  Object.assign(job, { status: 'queued', error: null, startedAt: null, finishedAt: null })
  analyze(job, 3_000, 15_000)
}

/* ---------- Brand Bible ---------- */

export type BrandRecord = (typeof world.brands)[number]
export function withScores(brand: BrandRecord): Brand {
  const input = brand as unknown as NayaBrandInput
  return { ...brand, completeness: nayaBrandCompleteness(input), gaps: nayaBrandGaps(input) }
}

/* ---------- Seeded work that is still in progress when the page opens ---------- */

{
  const [reel, blog] = [world.videos.find((video) => video.id === F.uid(301)), world.videos.find((video) => video.id === F.uid(302))]
  if (reel) later(180_000, () => finishVideo(reel))
  if (blog) render(blog, 60_000, 240_000)
  const post = world.videos.find((video) => video.id === F.uid(310))
  if (post) later(240_000, () => finishVideo(post))
  const posting = world.videos.find((video) => video.id === F.uid(305))
  if (posting) later(20_000, () => {
    posting.instagramStatus = 'published'
    posting.instagramPostedAt = iso()
    posting.instagramPermalink = 'https://www.instagram.com/reel/DEMO789/'
  })
  const [analyzing, waiting] = [world.jobs.find((job) => job.id === F.uid(411)), world.jobs.find((job) => job.id === F.uid(412))]
  if (analyzing) later(180_000, () => finishJob(analyzing))
  if (waiting) analyze(waiting, 90_000, 240_000)
}

/* ---------- Job Radar: list, "Segarkan" and the workspace's marks (apps/api radar.ts) ---------- */

const RADAR_COOLDOWN_MS = 5 * 60_000
const RADAR_PAGE_MAX = 100
/** The last sync, as the API reads it from naya_radar_sources (a scheduled one ran 35 minutes ago). */
const radarSync = {
  lastAttemptAt: SCENARIO === 'kosong' ? null as string | null : F.minutesAgo(35),
  lastSuccessAt: SCENARIO === 'kosong' ? null as string | null : F.minutesAgo(35),
  // "Sebagian gagal": Remote OK did not answer at the last sync (its openings stay listed).
  errors: new Map<string, string>(SCENARIO === 'sebagian' ? [['remoteok', 'HTTP 503']] : []),
}
let radarRefreshes = 0

export type RadarCategoryFilter = 'all' | 'uiux' | 'developer'
export type RadarMarkFilter = 'all' | 'saved' | 'applied'
export interface RadarQuery { category: RadarCategoryFilter; mark: RadarMarkFilter; source: string | null; q: string; limit: number; offset: number }

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T => (value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback)
const intOf = (value: string | null, fallback: number, min: number, upTo: number) => {
  const number = Number(value)
  return value !== null && value !== '' && Number.isInteger(number) ? Math.max(min, Math.min(upTo, number)) : fallback
}

/** The list's query string, read as the API reads it (unknown values fall back, numbers are clamped). */
export function radarQuery(query: URLSearchParams): RadarQuery {
  const source = query.get('source')
  return {
    category: oneOf(query.get('category'), ['all', 'uiux', 'developer'] as const, 'all'),
    mark: oneOf(query.get('mark'), ['all', 'saved', 'applied'] as const, 'all'),
    source: source && F.RADAR_SOURCES.some((item) => item.id === source) ? source : null,
    q: (query.get('q') ?? '').trim().slice(0, 100),
    limit: intOf(query.get('limit'), 30, 1, RADAR_PAGE_MAX),
    offset: intOf(query.get('offset') ?? query.get('cursor'), 0, 0, 100_000),
  }
}

const refreshAvailableAt = (now = Date.now()) => {
  const last = radarSync.lastAttemptAt ? Date.parse(radarSync.lastAttemptAt) : null
  return last !== null && now - last < RADAR_COOLDOWN_MS ? new Date(last + RADAR_COOLDOWN_MS).toISOString() : null
}

function radarRow(job: F.RadarFixture) {
  const mark = world.radarMarks.get(job.id)
  return {
    ...job,
    sourceLabel: F.RADAR_SOURCES.find((source) => source.id === job.source)?.label ?? job.source,
    saved: mark?.saved ?? false,
    applied: mark?.applied ?? false,
    note: mark?.note ?? null,
    markedByName: mark?.markedBy ?? null,
    markedAt: mark?.markedAt ?? null,
  }
}

/** GET /naya/radar: the same filters, counts and order as the API. */
export function radarList(input: RadarQuery) {
  const words = input.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)
  const rows = world.radarJobs
    .map(radarRow)
    .filter((job) => !input.source || job.source === input.source)
    .filter((job) => words.every((word) => [job.title, job.company, JSON.stringify(job.tags)].some((field) => field.toLowerCase().includes(word))))
  const inMark = (job: (typeof rows)[number], mark: RadarMarkFilter) => (mark === 'saved' ? job.saved : mark === 'applied' ? job.applied : job.isActive)
  const inCategory = (job: (typeof rows)[number], category: RadarCategoryFilter) => category === 'all' || job.category === category
  const count = (keep: (job: (typeof rows)[number]) => boolean) => rows.filter(keep).length
  const counts = {
    category: { all: count((job) => inMark(job, input.mark)), uiux: count((job) => inMark(job, input.mark) && job.category === 'uiux'), developer: count((job) => inMark(job, input.mark) && job.category === 'developer') },
    mark: { all: count((job) => inCategory(job, input.category) && job.isActive), saved: count((job) => inCategory(job, input.category) && job.saved), applied: count((job) => inCategory(job, input.category) && job.applied) },
  }
  const listed = rows
    .filter((job) => inMark(job, input.mark) && inCategory(job, input.category))
    .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? '') || b.fetchedAt.localeCompare(a.fetchedAt) || a.id.localeCompare(b.id))
  const page = listed.slice(input.offset, input.offset + input.limit)
  return {
    jobs: page,
    total: input.mark === 'all' ? counts.category[input.category] : counts.mark[input.mark],
    offset: input.offset,
    limit: input.limit,
    nextOffset: listed.length > input.offset + input.limit ? input.offset + input.limit : null,
    counts,
    sources: F.RADAR_SOURCES.map((source) => ({
      ...source,
      count: world.radarJobs.filter((job) => job.source === source.id && job.isActive).length,
      lastSuccessAt: radarSync.errors.has(source.id) || !radarSync.lastSuccessAt ? null : radarSync.lastSuccessAt,
      error: radarSync.errors.get(source.id) ?? null,
    })),
    lastSyncedAt: radarSync.lastSuccessAt,
    refreshAvailableAt: refreshAvailableAt(),
    fetchedAt: iso(),
  }
}

// What a "Segarkan" finds: a couple of openings the sources listed since the last sync.
const FRESH_RADAR: Omit<F.RadarFixture, 'id' | 'postedAt' | 'fetchedAt' | 'isActive'>[] = [
  { source: 'himalayas', category: 'uiux', title: 'Product Designer, Onboarding', company: 'Fernlight', location: 'Remote · Asia', salary: 'USD 70.000–90.000 per tahun', jobType: 'full-time', tags: ['Figma', 'Onboarding'], url: 'https://himalayas.app/companies/demo/jobs-fresh-1', summary: 'Mendesain ulang alur onboarding untuk aplikasi produktivitas tim.' },
  { source: 'weworkremotely', category: 'developer', title: 'React Native Developer', company: 'Fernlight', location: 'Anywhere in the World', salary: null, jobType: 'contract', tags: ['React Native', 'TypeScript'], url: 'https://weworkremotely.com/remote-jobs/demo-fresh-2', summary: null },
  { source: 'jobicy', category: 'developer', title: 'Senior Backend Engineer (Elixir)', company: 'Cobalt Reef', location: 'Remote · Eropa & Asia', salary: 'EUR 80.000–95.000 per tahun', jobType: 'full-time', tags: ['Elixir', 'Phoenix'], url: 'https://jobicy.com/jobs/demo-fresh-3', summary: null },
]

/** POST /naya/radar/refresh: a 429 inside the five-minute cooldown, else a sync that may add openings. */
export function refreshRadar(): { status: 429; body: { error: string; retryAfterSeconds: number; refreshAvailableAt: string } } | { status: 200; body: unknown } {
  const available = refreshAvailableAt()
  if (available) {
    const seconds = Math.max(1, Math.ceil((Date.parse(available) - Date.now()) / 1000))
    return { status: 429, body: { error: `Radar baru saja disinkronkan. Coba lagi dalam ${Math.max(1, Math.ceil(seconds / 60))} menit.`, retryAfterSeconds: seconds, refreshAvailableAt: available } }
  }
  const startedAt = iso()
  const fresh = FRESH_RADAR.slice(radarRefreshes, radarRefreshes + 2)
  radarRefreshes += fresh.length
  for (const job of fresh) world.radarJobs.unshift({ ...job, id: uuid(), postedAt: F.minutesAgo(15), fetchedAt: iso(), isActive: true })
  radarSync.lastAttemptAt = iso()
  radarSync.lastSuccessAt = iso()
  const sources = F.RADAR_SOURCES.map((source) => {
    const error = radarSync.errors.get(source.id)
    const listed = world.radarJobs.filter((job) => job.source === source.id && job.isActive).length
    return { id: source.id, label: source.label, status: error ? 'error' : 'ok', listed, kept: listed, ms: 400, ...(error ? { error } : {}) }
  })
  return { status: 200, body: { ok: true, report: { trigger: 'manual', startedAt, finishedAt: iso(), sources, inserted: fresh.length, updated: 0, duplicates: 0, deactivated: 0, purged: 0 }, refreshAvailableAt: refreshAvailableAt() } }
}

/** PUT /naya/radar/:id/mark (input already checked): only what is sent changes; nothing left, no row. */
export function markRadar(id: string, input: { saved?: boolean; applied?: boolean; note?: string | null }, persona: F.Persona) {
  if (!world.radarJobs.some((job) => job.id === id)) throw new HttpError(404, 'Lowongan tidak ditemukan.')
  const current = world.radarMarks.get(id) ?? { saved: false, applied: false, note: null, markedBy: persona.name, markedAt: iso() }
  const next: F.RadarMarkFixture = {
    saved: input.saved ?? current.saved,
    applied: input.applied ?? current.applied,
    note: input.note === undefined ? current.note : input.note || null,
    markedBy: persona.name,
    markedAt: iso(),
  }
  const empty = !next.saved && !next.applied && !next.note
  if (empty) world.radarMarks.delete(id)
  else world.radarMarks.set(id, next)
  return { id, saved: next.saved, applied: next.applied, note: next.note, markedByName: empty ? null : next.markedBy, markedAt: empty ? null : next.markedAt }
}
