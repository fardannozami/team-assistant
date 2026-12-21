import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lastSessionActivity, readArchivedTasks, readAttachmentCount, readCronJobs, readKanban, readKanbanGraph, readProfiles, readSessions, readTaskStatus, recentLogLines, relativeTime } from './hermes-files.js'
import { attachmentCount, collectAgentActivityFromFiles, collectArchivedTasks, collectTaskBoardFast, isArchivedCard, kanbanGraph, type Run } from './mission-control.js'

// Hermes' own files, read without starting the CLI.
const NOW = new Date(2026, 10, 25, 10, 10, 0).getTime()
const stamp = (msAgo: number) => {
  const at = new Date(NOW - msAgo)
  const pad = (value: number, size = 2) => String(value).padStart(size, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())},${pad(at.getMilliseconds(), 3)}`
}

describe('hermes files', () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'naya-hermes-'))
    const kanban = new Database(join(home, 'kanban.db'))
    kanban.run('create table tasks (id text primary key, title text not null, body text, assignee text, status text not null, priority integer default 0, created_at integer not null)')
    kanban.run("insert into tasks (id, title, assignee, status, priority, created_at) values ('t_1', 'Riset prospek', 'pm', 'running', 2, 1), ('t_2', 'Draft email', null, 'TODO', 0, 2), ('t_3', 'Lama', 'ceo', 'archived', 0, 3)")
    kanban.close()
    await mkdir(join(home, 'profiles', 'pm', 'logs'), { recursive: true })
    await writeFile(join(home, 'profiles', 'pm', 'logs', 'agent.log'), [
      `${stamp(10 * 60_000)} INFO run_agent: an old turn`,
      `${stamp(30_000)} INFO tools.registry: calling web_search`,
      'a continuation line',
    ].join('\n'))
    const state = new Database(join(home, 'profiles', 'pm', 'state.db'))
    state.run('create table sessions (id text primary key, started_at real not null, ended_at real, last_activity_at real)')
    state.run('insert into sessions values (?, ?, null, ?)', ['s1', (NOW - 60 * 60_000) / 1000, (NOW - 20 * 60_000) / 1000])
    state.close()
  })
  afterEach(async () => { await rm(home, { recursive: true, force: true }) })

  it('reads the open tasks of kanban.db, without archived ones (only counted)', async () => {
    expect(readKanban(home, {})).toEqual({
      boards: [{ slug: 'default', name: 'Default', current: true, total: 2, archived: 1 }],
      tasks: [
        { id: 't_1', title: 'Riset prospek', status: 'running', assignee: 'pm', priority: 2, board: 'default' },
        { id: 't_2', title: 'Draft email', status: 'todo', priority: 0, board: 'default' },
      ],
    })
    const board = await collectTaskBoardFast(home, async () => { throw new Error('the CLI is not needed') })
    expect(board.tasks).toMatchObject({ availability: 'available', data: [{ id: 't_1', board: 'default' }, { id: 't_2', board: 'default' }] })
  })

  it('reads every board, skips archived ones, and follows the current board', async () => {
    const board = async (slug: string, meta: Record<string, unknown>, title?: string) => {
      await mkdir(join(home, 'kanban', 'boards', slug), { recursive: true })
      await writeFile(join(home, 'kanban', 'boards', slug, 'board.json'), JSON.stringify({ slug, ...meta }))
      const db = new Database(join(home, 'kanban', 'boards', slug, 'kanban.db'))
      db.run('create table tasks (id text primary key, title text not null, assignee text, status text not null, priority integer, created_at integer not null)')
      if (title) db.run("insert into tasks values ('t_9', ?, 'sales', 'review', null, 1)", [title])
      db.close()
    }
    await board('sales', { name: 'Sales' }, 'Proposal klien')
    await board('old', { name: 'Old', archived: true }, 'Tidak terbaca')
    await writeFile(join(home, 'kanban', 'current'), 'sales\n')
    const kanban = readKanban(home, {})!
    expect(kanban.boards).toEqual([{ slug: 'default', name: 'Default', current: false, total: 2, archived: 1 }, { slug: 'sales', name: 'Sales', current: true, total: 1, archived: 0 }])
    expect(kanban.tasks.at(-1)).toEqual({ id: 't_9', title: 'Proposal klien', status: 'review', assignee: 'sales', board: 'sales' })
    expect(readKanban(home, { HERMES_KANBAN_BOARD: 'missing' })!.boards.find((item) => item.current)?.slug).toBe('default')
    expect(readKanban(join(home, 'missing'), {})).toBeUndefined()
  })

  /** Without kanban.db the CLI is the fallback; with it, never. */
  const noCli: Run = async () => { throw new Error('the CLI is not needed') }

  it('lists archived cards for the Arsip column, most recently archived first', async () => {
    const db = new Database(join(home, 'kanban.db'))
    db.run('create table task_events (id integer primary key autoincrement, task_id text not null, run_id integer, kind text not null, payload text, created_at integer not null)')
    db.run("insert into tasks (id, title, assignee, status, priority, created_at) values ('t_4', 'Brosur lama', 'design', 'archived', 1, 4)")
    db.run("insert into task_events (task_id, kind, created_at) values ('t_3', 'archived', 1790000000), ('t_4', 'archived', 1790000100), ('t_4', 'commented', 1790000200)")
    db.close()
    expect(readArchivedTasks(home, {}, {})).toEqual([
      { id: 't_4', title: 'Brosur lama', status: 'archived', assignee: 'design', priority: 1, board: 'default', archivedAt: new Date(1790000100 * 1000).toISOString() },
      { id: 't_3', title: 'Lama', status: 'archived', assignee: 'ceo', priority: 0, board: 'default', archivedAt: new Date(1790000000 * 1000).toISOString() },
    ])
    expect(readArchivedTasks(home, { limit: 1 }, {})!.map((task) => task.id)).toEqual(['t_4'])
    expect(readArchivedTasks(home, { board: 'missing' }, {})).toEqual([])
    expect(readArchivedTasks(join(home, 'missing'), {}, {})).toBeUndefined()
    const snapshot = await collectArchivedTasks({ limit: 5 }, home, noCli)
    expect(snapshot.tasks).toMatchObject({ availability: 'available', data: [{ id: 't_4' }, { id: 't_3' }] })
  })

  it('reads archived cards through the CLI when there is no kanban.db', async () => {
    const calls: string[][] = []
    const listed = [{ id: 't_1', title: 'Aktif', status: 'ready' }, { id: 't_8', title: 'Lama', status: 'archived' }, { id: 't_9', title: 'Lebih lama', status: 'archived' }]
    const snapshot = await collectArchivedTasks({ board: 'sales', limit: 1 }, join(home, 'missing'), async (_file, args) => { calls.push(args); return JSON.stringify(listed) })
    expect(calls).toEqual([['kanban', '--board', 'sales', 'list', '--archived', '--json']])
    expect(snapshot.tasks.data).toEqual([{ id: 't_8', title: 'Lama', status: 'archived', board: 'sales' }])
    await expect(collectArchivedTasks({ board: '--all' }, home, noCli)).rejects.toThrow('Invalid board.')
  })

  it('reads how cards wait on each other, a card\'s status and its attachments', async () => {
    const db = new Database(join(home, 'kanban.db'))
    db.run('create table task_links (parent_id text not null, child_id text not null, primary key (parent_id, child_id))')
    db.run("insert into task_links values ('t_2', 't_1'), ('t_3', 't_1')")
    db.run('create table task_attachments (id integer primary key autoincrement, task_id text not null, filename text not null, stored_path text not null, created_at integer not null)')
    db.run("insert into task_attachments (task_id, filename, stored_path, created_at) values ('t_3', 'a.pdf', '/x', 1), ('t_3', 'b.pdf', '/y', 2)")
    db.close()
    const graph = readKanbanGraph(home, undefined, {})!
    expect(graph.board).toBe('default')
    expect(graph.cards.get('t_3')).toEqual({ id: 't_3', title: 'Lama', status: 'archived', assignee: 'ceo' })
    expect(graph.parents.get('t_1')).toEqual(['t_2', 't_3'])
    expect(graph.children.get('t_3')).toEqual(['t_1'])
    expect(readKanbanGraph(home, 'missing', {})).toBeNull()
    expect(readKanbanGraph(join(home, 'missing'), undefined, {})).toBeUndefined()
    expect([readTaskStatus(home, 'default', 't_2', {}), readTaskStatus(home, 'default', 't_x', {}), readTaskStatus(join(home, 'missing'), undefined, 't_2', {})]).toEqual(['todo', null, undefined])
    expect([readAttachmentCount(home, 'default', 't_3', {}), readAttachmentCount(home, undefined, 't_1', {}), readAttachmentCount(join(home, 'missing'), undefined, 't_1', {})]).toEqual([2, 0, undefined])
    expect([await isArchivedCard('t_3', 'default', home, noCli), await isArchivedCard('t_1', 'default', home, noCli), await isArchivedCard('--x', 'default', home, noCli)]).toEqual([true, false, false])
    expect(await attachmentCount('t_3', 'default', home, noCli)).toBe(2)
    expect((await kanbanGraph('t_1', undefined, home, noCli))?.parents.get('t_1')).toEqual(['t_2', 't_3'])
  })

  it('reads a card\'s links through the CLI when there is no kanban.db', async () => {
    const show = (id: string, status: string, parents: string[], children: string[]) => JSON.stringify({ task: { id, title: id, status }, parents, children })
    const outputs: Record<string, string> = {
      list: JSON.stringify([{ id: 't_root', title: 'Root', status: 'todo' }, { id: 't_a', title: 'A', status: 'ready' }, { id: 't_b', title: 'B', status: 'done' }, { id: 't_c', title: 'C', status: 'archived' }]),
      t_root: show('t_root', 'todo', ['t_a', 't_b', 't_c'], []),
      t_a: show('t_a', 'ready', [], ['t_root']),
    }
    const calls: string[][] = []
    const run: Run = async (_file, args) => { calls.push(args); return args.includes('list') ? outputs.list! : outputs[args[args.indexOf('show') + 1]!]! }
    const graph = (await kanbanGraph('t_root', 'sales', join(home, 'missing'), run))!
    expect(calls).toEqual([
      ['kanban', '--board', 'sales', 'list', '--archived', '--json'],
      ['kanban', '--board', 'sales', 'show', 't_root', '--json'],
      ['kanban', '--board', 'sales', 'show', 't_a', '--json'],
    ])
    expect(graph.parents.get('t_root')).toEqual(['t_a', 't_b', 't_c'])
    expect(graph.children.get('t_a')).toEqual(['t_root'])
    expect(graph.cards.get('t_c')?.status).toBe('archived')
    expect((await kanbanGraph('t_gone', 'sales', join(home, 'missing'), async () => outputs.list!))?.cards.has('t_gone')).toBe(false)
    const attachments = await attachmentCount('t_a', undefined, join(home, 'missing'), async () => JSON.stringify([{ id: 1 }, { id: 2 }, { id: 3 }]))
    expect(attachments).toBe(3)
  })

  it('keeps only the log lines of the last minutes', () => {
    const recent = recentLogLines(join(home, 'profiles', 'pm', 'logs', 'agent.log'), 3 * 60_000, NOW)
    expect(recent).toContain('calling web_search')
    expect(recent).not.toContain('an old turn')
    expect(recentLogLines(join(home, 'nothing.log'), 3 * 60_000, NOW)).toBe('')
  })

  it('reads when the newest session last moved', () => {
    expect(lastSessionActivity(join(home, 'profiles', 'pm', 'state.db'))).toBe(NOW - 20 * 60_000)
    expect(lastSessionActivity(join(home, 'state.db'))).toBeUndefined()
  })

  it('tells which agents are active from their files alone', () => {
    const snapshot = collectAgentActivityFromFiles(['pm', 'ceo'], home, NOW)
    expect(snapshot.agents).toEqual([
      expect.objectContaining({ profile: 'pm', availability: 'available', active: true, kind: 'tools' }),
      expect.objectContaining({ profile: 'ceo', availability: 'available', active: false }),
    ])
  })

  it('lists profiles with model, display name and gateway, without the CLI', async () => {
    await writeFile(join(home, 'config.yaml'), 'model:\n  default: "stepfun/step-3.7-flash:free"\n  provider: nous\n')
    await writeFile(join(home, 'profile.yaml'), 'display_name: Asisten Umum\n')
    await writeFile(join(home, 'gateway.pid'), JSON.stringify({ pid: process.pid, kind: 'hermes-gateway' }))
    await writeFile(join(home, 'gateway_state.json'), JSON.stringify({ gateway_state: 'running', served_profiles: ['default', 'pm'], parked_profiles: {} }))
    await writeFile(join(home, 'profiles', 'pm', 'config.yaml'), 'model: gemini-2.5-flash-lite\n')
    await mkdir(join(home, 'profiles', 'ceo'), { recursive: true })
    await writeFile(join(home, 'profiles', 'ceo', 'config.yaml'), 'model:\n  default: gemini-2.5-flash-lite\n')
    await mkdir(join(home, 'profiles', 'logs-only'), { recursive: true })
    await mkdir(join(home, 'profiles', 'gone'), { recursive: true })
    await writeFile(join(home, 'profiles', 'gone', 'config.yaml'), 'model: x\n')
    await mkdir(join(home, 'profiles', '.deleted', 'gone'), { recursive: true })
    expect(readProfiles(home)).toEqual([
      { name: 'default', model: 'stepfun/step-3.7-flash:free', gateway: 'Running', displayName: 'Asisten Umum' },
      // Not served by the default gateway, and no gateway of its own.
      { name: 'ceo', model: 'gemini-2.5-flash-lite', gateway: 'Stopped' },
      { name: 'pm', model: 'gemini-2.5-flash-lite', gateway: 'Running' },
    ])
    // The default gateway is gone: nothing it served runs.
    await writeFile(join(home, 'gateway.pid'), JSON.stringify({ pid: 2 ** 30 }))
    expect(readProfiles(home)!.map((profile) => profile.gateway)).toEqual(['Stopped', 'Stopped', 'Stopped'])
    expect(readProfiles(join(home, 'missing'))).toBeUndefined()
  })

  it('lists sessions newest first, without tool, child, hidden or archived ones', () => {
    const state = new Database(join(home, 'profiles', 'pm', 'state.db'))
    state.run('alter table sessions add column title text')
    state.run('alter table sessions add column display_name text')
    state.run("alter table sessions add column source text not null default 'cli'")
    state.run('alter table sessions add column parent_session_id text')
    state.run('alter table sessions add column archived integer not null default 0')
    state.run('alter table sessions add column hidden integer not null default 0')
    const at = (msAgo: number) => (NOW - msAgo) / 1000
    state.run("insert into sessions (id, started_at, last_activity_at, title, source) values ('s2', ?, ?, 'Riset prospek', 'api_server')", [at(5 * 60_000), at(2 * 60_000)])
    state.run("insert into sessions (id, started_at, last_activity_at, source) values ('s3', ?, ?, 'tool')", [at(60_000), at(60_000)])
    state.run("insert into sessions (id, started_at, last_activity_at, parent_session_id) values ('s4', ?, ?, 's2')", [at(60_000), at(60_000)])
    state.run("insert into sessions (id, started_at, last_activity_at, hidden) values ('s5', ?, ?, 1)", [at(60_000), at(60_000)])
    state.close()
    expect(readSessions(join(home, 'profiles', 'pm'), 20, NOW)).toEqual([
      { title: 'Riset prospek', preview: '', lastActive: '2m ago', id: 's2', source: 'api_server' },
      { title: 'Sesi tanpa judul', preview: '', lastActive: '20m ago', id: 's1', source: 'cli' },
    ])
    expect(readSessions(join(home, 'profiles', 'ceo'))).toBeUndefined()
  })

  it('words times like Hermes', () => {
    expect([30_000, 5 * 60_000, 3 * 3_600_000, 30 * 3_600_000, 3 * 86_400_000].map((ago) => relativeTime(NOW - ago, NOW))).toEqual(['just now', '5m ago', '3h ago', 'yesterday', '3d ago'])
    expect(relativeTime(new Date(2026, 9, 1).getTime(), NOW)).toBe('2026-10-01')
  })

  it('reads cron jobs from jobs.json, without their error text', async () => {
    await mkdir(join(home, 'profiles', 'pm', 'cron'), { recursive: true })
    await writeFile(join(home, 'profiles', 'pm', 'cron', 'jobs.json'), JSON.stringify({ jobs: [
      { id: 'a1', name: 'Laporan pagi', schedule: { kind: 'cron', display: '0 8 * * *' }, schedule_display: '0 8 * * *', enabled: true, state: 'scheduled', repeat: { times: null, completed: 3 }, next_run_at: new Date(NOW - 60 * 60_000).toISOString(), last_run_at: '2026-11-24T08:00:00+07:00', last_status: 'error', last_error: 'sk-secret leaked' },
      { id: 'b2', schedule: { kind: 'interval', display: 'every 1m' }, enabled: false, state: 'paused', repeat: { times: 5, completed: 2 }, next_run_at: new Date(NOW - 60 * 60_000).toISOString() },
    ] }))
    const jobs = readCronJobs(join(home, 'profiles', 'pm'), 'pm', NOW)
    expect(jobs).toEqual([
      { name: 'Laporan pagi', schedule: '0 8 * * *', id: 'a1', status: 'active', nextRun: new Date(NOW - 60 * 60_000).toISOString(), overdue: true, repeat: '∞', lastRun: '2026-11-24T08:00:00+07:00', lastRunOk: false, agent: 'pm' },
      { name: 'b2', schedule: 'every 1m', id: 'b2', status: 'paused', nextRun: new Date(NOW - 60 * 60_000).toISOString(), repeat: '2/5', agent: 'pm' },
    ])
    expect(JSON.stringify(jobs)).not.toContain('sk-secret')
    expect(readCronJobs(join(home, 'profiles', 'ceo'), 'ceo')).toEqual([])
  })
})
