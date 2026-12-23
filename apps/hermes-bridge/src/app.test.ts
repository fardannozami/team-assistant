import { Database } from 'bun:sqlite'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBridge } from './app.js'
import { ATTACHMENTS_CLEANUP_SCRIPT, HERMES_PYTHON, REVIEW_NOTE, UNARCHIVE_SCRIPT } from './kanban-write.js'
import type { Run, TaskBoardSnapshot } from './mission-control.js'

const TOKEN = 'bridge-token-for-tests'
const board: TaskBoardSnapshot = {
  tasks: { availability: 'available', data: [
    { id: 't_review', title: 'Draft proposal', status: 'review', assignee: 'sales' },
    { id: 't_run', title: 'Riset FMCG', status: 'running', assignee: 'sales' },
    { id: 't_design', title: 'Moodboard', status: 'review', assignee: 'design', board: 'design' },
  ] },
  fetchedAt: new Date().toISOString(),
}
const actor = { id: 'u1', name: 'Fardan', role: 'PM' }

// Hermes' home with the same cards in kanban.db, plus archived ones: t_old (with a file) and t_root
// with its unfinished subtask t_sub; and done ones: t_fin (with a file) and t_used, which t_review
// still waits on.
let home: string
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'naya-bridge-'))
  const db = new Database(join(home, 'kanban.db'))
  db.run('create table tasks (id text primary key, title text not null, assignee text, status text not null, priority integer, created_at integer not null, completed_at integer)')
  db.run('create table task_links (parent_id text not null, child_id text not null, primary key (parent_id, child_id))')
  db.run('create table task_events (id integer primary key autoincrement, task_id text not null, run_id integer, kind text not null, payload text, created_at integer not null)')
  db.run('create table task_attachments (id integer primary key autoincrement, task_id text not null, filename text not null, stored_path text not null, created_at integer not null)')
  db.run("insert into tasks (id, title, assignee, status, created_at) values ('t_review', 'Draft proposal', 'sales', 'review', 1), ('t_run', 'Riset FMCG', 'sales', 'running', 2), ('t_old', 'Brosur 2025', 'design', 'archived', 3), ('t_root', 'Kampanye', 'sales', 'archived', 4), ('t_sub', 'Riset kanal', 'sales', 'archived', 5), ('t_fin', 'Laporan akhir', 'sales', 'done', 6), ('t_used', 'Riset awal', 'sales', 'done', 7)")
  db.run("insert into task_links values ('t_sub', 't_root'), ('t_used', 't_review')")
  db.run("insert into task_events (task_id, kind, created_at) values ('t_old', 'archived', 1790000000), ('t_root', 'archived', 1790000100), ('t_sub', 'archived', 1790000100)")
  db.run("insert into task_attachments (task_id, filename, stored_path, created_at) values ('t_old', 'brosur.pdf', '/opt/data/kanban/attachments/t_old/brosur.pdf', 1), ('t_fin', 'laporan.docx', '/opt/data/kanban/attachments/t_fin/laporan.docx', 6)")
  db.close()
})
afterAll(async () => { await rm(home, { recursive: true, force: true }) })

function bridge(outputs: Record<string, string> = {}) {
  const calls: string[][] = []
  const run: Run = async (file, args) => {
    calls.push(file === HERMES_PYTHON ? ['python', args[2] === UNARCHIVE_SCRIPT ? 'unarchive' : args[2] === ATTACHMENTS_CLEANUP_SCRIPT ? 'cleanup' : '?', ...args.slice(3)] : args)
    if (args.includes('create')) return JSON.stringify({ id: 't_new' })
    return outputs[file === HERMES_PYTHON ? 'python' : args.find((arg) => outputs[arg] !== undefined) ?? ''] ?? ''
  }
  const app = createBridge({ token: TOKEN, run, board: async () => board, hermesHome: home })
  const send = (method: string, path: string, body?: unknown, token = TOKEN) =>
    app.request(path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const post = (path: string, body: unknown, token = TOKEN) => send('POST', path, body, token)
  return { app, calls, post, send }
}

describe('hermes-bridge', () => {
  it('needs the token for everything but the health check', async () => {
    const { app, post, calls } = bridge()
    expect((await app.request('/health')).status).toBe(200)
    expect((await app.request('/tasks')).status).toBe(401)
    expect((await post('/tasks', { title: 'x', actor }, 'wrong-token-of-same-size!')).status).toBe(401)
    expect(calls).toEqual([])
    expect(() => createBridge({ token: 'short' })).toThrow()
  })

  it('creates instructions and reviews tasks for the given person', async () => {
    const { post, calls } = bridge()
    const created = await post('/tasks', { title: 'Carikan 20 prospek FMCG', actor })
    expect(await created.json()).toEqual({ id: 't_new' })
    expect((await post('/tasks/t_review/approve', { note: 'Oke', actor })).status).toBe(200)
    const changed = await post('/tasks/t_design/changes', { note: 'Kontras kurang', board: 'design', actor })
    expect(await changed.json()).toEqual({ ok: true, assignee: 'design', status: 'review' })
    expect(calls).toEqual([
      ['kanban', 'create', 'Carikan 20 prospek FMCG', '--body', REVIEW_NOTE, '--triage', '--created-by', 'Fardan (PM)', '--json'],
      ['kanban', 'complete', 't_review', '--result', 'Disetujui oleh Fardan (PM): Oke'],
      ['kanban', '--board', 'design', 'reopen-review', 't_design', '--reason', '[Revisi dari Fardan (PM)] Kontras kurang'],
    ])
  })

  it('refuses unknown tasks, wrong states, missing notes and missing actors', async () => {
    const { post, calls } = bridge()
    expect((await post('/tasks/t_missing/approve', { actor })).status).toBe(404)
    expect((await post('/tasks/t_design/approve', { actor })).status).toBe(404) // other board
    expect((await post('/tasks/t_run/approve', { actor })).status).toBe(409)
    const noReason = await post('/tasks/t_review/reject', { note: ' ', actor })
    expect(noReason.status).toBe(400)
    expect(await noReason.json()).toEqual({ error: 'Alasan penolakan wajib diisi.' })
    expect((await post('/tasks', { title: 'x' })).status).toBe(400)
    expect(calls).toEqual([])
  })

  it('lists the Arsip column on demand, newest first', async () => {
    const { send, calls } = bridge()
    const response = await send('GET', '/tasks/archived?board=default&limit=2')
    expect(response.status).toBe(200)
    const body = await response.json() as { tasks: { availability: string; data: { id: string; board: string; archivedAt?: string }[] } }
    expect(body.tasks.data.map((task) => task.id)).toEqual(['t_sub', 't_root']) // archived together: newest card first
    expect(body.tasks.data[1]).toMatchObject({ board: 'default', archivedAt: new Date(1790000100 * 1000).toISOString() })
    expect((await send('GET', '/tasks/archived?board=../x')).status).toBe(400)
    expect(calls).toEqual([])
  })

  it('keeps an archived card readable but refuses its review actions', async () => {
    const { post, send, calls } = bridge({ attachments: '[]' })
    const refused = await post('/tasks/t_old/approve', { board: 'default', actor })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'Kartu ini sudah diarsipkan. Pulihkan dulu untuk mengubahnya.' })
    expect((await post('/tasks/t_old/comment', { note: 'x', board: 'default', actor })).status).toBe(409)
    expect((await send('GET', '/tasks/t_old/attachments?board=default')).status).toBe(200)
    expect(calls).toEqual([['kanban', '--board', 'default', 'attachments', 't_old', '--json']])
  })

  it('archives a card for the given person, and refuses one an agent works on', async () => {
    const { post, calls } = bridge()
    const archived = await post('/tasks/t_review/archive', { note: 'Klien batal', board: 'default', actor })
    expect(archived.status).toBe(200)
    expect(await archived.json()).toEqual({ ok: true, archivedIds: ['t_review'], archived: [{ id: 't_review', from: 'review' }], title: 'Draft proposal', assignee: 'sales', status: 'review' })
    const running = await post('/tasks/t_run/archive', { board: 'default', actor })
    expect(running.status).toBe(409)
    expect((await post('/tasks/t_old/archive', { board: 'default', actor })).status).toBe(409)
    expect((await post('/tasks/t_missing/archive', { board: 'default', actor })).status).toBe(404)
    expect((await post('/tasks/t_review/archive', { board: 'nope', actor })).status).toBe(404)
    expect((await post('/tasks/t_review/archive', { board: 'default' })).status).toBe(400)
    expect(calls).toEqual([
      ['kanban', '--board', 'default', 'comment', 't_review', '[Diarsipkan oleh Fardan (PM)] Klien batal', '--author', 'Fardan (PM)'],
      ['kanban', '--board', 'default', 'archive', 't_review'],
    ])
  })

  it('restores a card with the statuses daily kept', async () => {
    const { post, calls } = bridge({ python: '{"restored": [{"id": "t_root", "status": "todo"}, {"id": "t_sub", "status": "ready"}]}' })
    const restored = await post('/tasks/t_root/unarchive', { board: 'default', actor, from: { t_root: 'todo', t_sub: 'ready' } })
    expect(await restored.json()).toEqual({ ok: true, restoredIds: ['t_root', 't_sub'], restored: [{ id: 't_root', status: 'todo' }, { id: 't_sub', status: 'ready' }] })
    expect(calls).toEqual([['python', 'unarchive', 't_root', 'default', 'Fardan (PM)', '[Dipulihkan oleh Fardan (PM)]', '{"t_root":"todo","t_sub":"ready"}']])
  })

  it('deletes archived and done cards, cleaning up their attachments, and nothing else', async () => {
    const { send, calls } = bridge({ python: '{"rows": 1, "folder": true}' })
    const deleted = await send('DELETE', '/tasks/t_old?board=default')
    expect(await deleted.json()).toEqual({ ok: true, title: 'Brosur 2025', attachments: 1, previousStatus: 'archived' })
    // A done card straight from Selesai: archived first, its attachment counted and cleaned up too.
    const finished = await send('DELETE', '/tasks/t_fin?board=default')
    expect(await finished.json()).toEqual({ ok: true, title: 'Laporan akhir', attachments: 1, previousStatus: 'done' })
    expect((await send('DELETE', '/tasks/t_review?board=default')).status).toBe(409)
    expect((await send('DELETE', '/tasks/t_missing?board=default')).status).toBe(404)
    expect(calls).toEqual([
      ['kanban', '--board', 'default', 'archive', '--rm', 't_old'],
      ['python', 'cleanup', 't_old', 'default'],
      ['kanban', '--board', 'default', 'archive', 't_fin'],
      ['kanban', '--board', 'default', 'archive', '--rm', 't_fin'],
      ['python', 'cleanup', 't_fin', 'default'],
    ])
  })

  it('refuses a done card another card still waits on, saying which one', async () => {
    const { send, calls } = bridge()
    const refused = await send('DELETE', '/tasks/t_used?board=default')
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'Kartu tidak bisa dihapus karena masih dipakai oleh kartu aktif "Draft proposal" (#t_review, Menunggu review). Selesaikan atau arsipkan kartu tersebut terlebih dulu.' })
    expect(calls).toEqual([])
  })

  it('declares presence only for valid profile names', async () => {
    const { post } = bridge()
    expect((await post('/presence', { agent: 'sales' })).status).toBe(200)
    expect((await post('/presence', { agent: '../etc' })).status).toBe(400)
  })
})
