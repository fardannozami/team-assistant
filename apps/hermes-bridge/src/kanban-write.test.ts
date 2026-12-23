import { describe, expect, it } from 'bun:test'
import type { KanbanGraph } from './hermes-files.js'
import { archive, archivedFrom, archiveOrder, ATTACHMENTS_CLEANUP_SCRIPT, createInstruction, DELETE_UNDONE_NOTE, HERMES_PYTHON, removeCard, REREVIEW_SCRIPT, review, REVIEW_NOTE, unarchive, UNARCHIVE_SCRIPT, WRITE_TIMEOUT_MS, WriteError, type Actor } from './kanban-write.js'
import type { Run, RunOptions } from './mission-control.js'

const actor: Actor = { id: 'u1', name: 'Fardan', role: 'PM' }

function recorder(outputs: string[] = []) {
  const calls: { file: string; args: string[]; options?: RunOptions }[] = []
  const run: Run = async (file, args, options) => {
    calls.push({ file, args, options })
    return outputs.shift() ?? ''
  }
  return { calls, run }
}

describe('instructions', () => {
  it('parks an unassigned instruction in triage and returns its id', async () => {
    const { calls, run } = recorder([JSON.stringify({ id: 't_1a2b' })])
    await expect(createInstruction({ title: ' Carikan 20 prospek FMCG ', body: 'Jakarta\nIT/Purchasing', board: 'sales' }, actor, run)).resolves.toEqual({ id: 't_1a2b', board: 'sales' })
    expect(calls[0]!.args).toEqual(['kanban', '--board', 'sales', 'create', 'Carikan 20 prospek FMCG', '--body', `Jakarta\nIT/Purchasing\n\n---\n${REVIEW_NOTE}`, '--triage', '--created-by', 'Fardan (PM)', '--json'])
    expect(calls[0]!.options).toMatchObject({ timeoutMs: WRITE_TIMEOUT_MS, logAs: 'hermes kanban --board sales create' })
  })

  it('assigns straight to an agent, or parks in triage for claude-worker (never Hermes decompose)', async () => {
    const direct = recorder([JSON.stringify({ id: 't_1' })])
    await createInstruction({ title: 'Audit website', assignee: 'sales' }, actor, direct.run)
    expect(direct.calls[0]!.args).toEqual(['kanban', 'create', 'Audit website', '--body', REVIEW_NOTE, '--assignee', 'sales', '--created-by', 'Fardan (PM)', '--json'])

    const split = recorder([JSON.stringify({ id: 't_2' })])
    await createInstruction({ title: 'Kampanye FMCG', decompose: true } as Parameters<typeof createInstruction>[0], actor, split.run)
    expect(split.calls.map((call) => call.args)).toEqual([
      ['kanban', 'create', 'Kampanye FMCG', '--body', REVIEW_NOTE, '--triage', '--created-by', 'Fardan (PM)', '--json'],
    ])
  })

  it('creates a follow-up card that waits on the card it continues, once per key', async () => {
    const next = recorder([JSON.stringify({ id: 't_9' })])
    await createInstruction({ title: 'PRD', assignee: 'naya-2b', parent: 't_1', idempotencyKey: 'naya-continue-t_1-development' }, actor, next.run)
    expect(next.calls[0]!.args).toEqual(['kanban', 'create', 'PRD', '--body', REVIEW_NOTE, '--assignee', 'naya-2b', '--parent', 't_1', '--idempotency-key', 'naya-continue-t_1-development', '--created-by', 'Fardan (PM)', '--json'])
    const { calls, run } = recorder()
    await expect(createInstruction({ title: 'x', parent: '--all' }, actor, run)).rejects.toThrow('Task tidak dikenal.')
    await expect(createInstruction({ title: 'x', idempotencyKey: 'a b' }, actor, run)).rejects.toThrow('idempotensi')
    expect(calls).toEqual([])
  })

  it('validates input before running anything', async () => {
    const { calls, run } = recorder()
    await expect(createInstruction({ title: '   ' }, actor, run)).rejects.toThrow('Judul wajib diisi.')
    await expect(createInstruction({ title: 'x'.repeat(201) }, actor, run)).rejects.toThrow('maksimal 200')
    await expect(createInstruction({ title: 'ok', board: '../x' }, actor, run)).rejects.toThrow('Board tidak dikenal.')
    await expect(createInstruction({ title: 'ok', assignee: '--force' }, actor, run)).rejects.toThrow('Agent tidak dikenal.')
    expect(calls).toEqual([])
  })

  it('keeps text from reading as an option', async () => {
    const { calls, run } = recorder([JSON.stringify({ id: 't_3' })])
    await createInstruction({ title: '--assignee root' }, actor, run)
    expect(calls[0]!.args[2]).toBe('‐‐assignee root')
  })

  it('reports a missing id as a Hermes failure', async () => {
    const { run } = recorder(['not json'])
    await expect(createInstruction({ title: 'ok' }, actor, run)).rejects.toMatchObject({ status: 502 })
  })
})

describe('reviews', () => {
  it('approves, sends back with a note, rejects and comments', async () => {
    const { calls, run } = recorder()
    await review('approve', 't_1', 'review', 'Mantap', undefined, actor, run)
    await review('changes', 't_1', 'review', 'Tombol checkout jadi 2 kata', 'design', actor, run)
    await review('reject', 't_1', 'review', 'Bukan target enterprise', undefined, actor, run)
    await review('reject', 't_2', 'ready', 'Duplikat', undefined, actor, run)
    await review('comment', 't_2', 'running', 'Pakai data Q3', undefined, actor, run)
    expect(calls.map((call) => call.args)).toEqual([
      ['kanban', 'complete', 't_1', '--result', 'Disetujui oleh Fardan (PM): Mantap'],
      ['kanban', '--board', 'design', 'reopen-review', 't_1', '--reason', '[Revisi dari Fardan (PM)] Tombol checkout jadi 2 kata'],
      ['kanban', 'reopen-review', 't_1'],
      ['kanban', 'block', 't_1', '--kind', 'needs_input', '[Ditolak oleh Fardan (PM)] Bukan target enterprise'],
      ['kanban', 'block', 't_2', '--kind', 'needs_input', '[Ditolak oleh Fardan (PM)] Duplikat'],
      ['kanban', 'comment', 't_2', 'Pakai data Q3', '--author', 'Fardan (PM)'],
    ])
    expect(calls.every((call) => !call.options?.logAs?.includes('Fardan'))).toBe(true)
  })

  it('requires a note for changes and rejections, and the right status', async () => {
    const { calls, run } = recorder()
    await expect(review('changes', 't_1', 'review', ' ', undefined, actor, run)).rejects.toThrow('Catatan revisi wajib diisi.')
    await expect(review('reject', 't_1', 'review', undefined, undefined, actor, run)).rejects.toThrow('Alasan penolakan wajib diisi.')
    await expect(review('approve', 't_1', 'running', '', undefined, actor, run)).rejects.toMatchObject({ status: 409 })
    await expect(review('reject', 't_1', 'done', 'x', undefined, actor, run)).rejects.toMatchObject({ status: 409 })
    expect(calls).toEqual([])
  })

  it('passes Hermes\' own refusal on', async () => {
    const run: Run = async () => { throw Object.assign(new Error('exit 1'), { stderr: 'cannot block t_1\n' }) }
    const error = await review('comment', 't_1', 'review', 'x', undefined, actor, run).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(WriteError)
    expect((error as WriteError).message).toBe('Hermes menolak: cannot block t_1')
  })
})

describe('retry', () => {
  it('unblocks a held task, with an optional note first', async () => {
    const { calls, run } = recorder()
    await review('retry', 't_1', 'blocked', '', undefined, actor, run)
    await review('retry', 't_2', 'blocked', 'API key sudah diganti', 'sales', actor, run)
    expect(calls.map((call) => call.args)).toEqual([
      ['kanban', 'unblock', 't_1'],
      ['kanban', '--board', 'sales', 'comment', 't_2', '[Dicoba lagi oleh Fardan (PM)] API key sudah diganti', '--author', 'Fardan (PM)'],
      ['kanban', '--board', 'sales', 'unblock', 't_2'],
    ])
    await expect(review('retry', 't_3', 'running', '', undefined, actor, run)).rejects.toMatchObject({ status: 409 })
  })
})

describe('re-review', () => {
  it('moves a done card back to review through Hermes\' Python, keeping the note out of the log', async () => {
    const { calls, run } = recorder()
    await review('rereview', 't_1', 'done', '', undefined, actor, run)
    await review('rereview', 't_2', 'done', 'Harga belum dicek', 'sales', actor, run)
    expect(calls.map((call) => [call.file, ...call.args])).toEqual([
      [HERMES_PYTHON, '-I', '-c', REREVIEW_SCRIPT, 't_1', '', 'Fardan (PM)', '[Direview lagi oleh Fardan (PM)]'],
      [HERMES_PYTHON, '-I', '-c', REREVIEW_SCRIPT, 't_2', 'sales', 'Fardan (PM)', '[Direview lagi oleh Fardan (PM)] Harga belum dicek'],
    ])
    expect(calls.map((call) => call.options?.logAs)).toEqual(['hermes kanban rereview t_1', 'hermes kanban --board sales rereview t_2'])
  })

  it('only takes done cards', async () => {
    const { calls, run } = recorder()
    await expect(review('rereview', 't_1', 'review', '', undefined, actor, run)).rejects.toMatchObject({ status: 409 })
    expect(calls).toEqual([])
  })
})

/** A board: [id, status] cards and [parent, child] links (the child waits on the parent). */
function board(cards: [string, string][], links: [string, string][] = []): KanbanGraph {
  const graph: KanbanGraph = { board: 'sales', cards: new Map(), parents: new Map(), children: new Map() }
  for (const [id, status] of cards) graph.cards.set(id, { id, title: `Kartu ${id}`, status })
  for (const [parent, child] of links) {
    graph.parents.set(child, [...(graph.parents.get(child) ?? []), parent])
    graph.children.set(parent, [...(graph.children.get(parent) ?? []), child])
  }
  return graph
}

// A split card: t_root waits on its subtasks; t_s3 also waits on t_s2.
const split = () => board(
  [['t_root', 'todo'], ['t_s1', 'done'], ['t_s2', 'ready'], ['t_s3', 'todo']],
  [['t_s1', 't_root'], ['t_s2', 't_root'], ['t_s3', 't_root'], ['t_s2', 't_s3']],
)

describe('archive', () => {
  it('archives a split card with its unfinished subtasks, waiting ones first, after a comment', async () => {
    const { calls, run } = recorder()
    const result = await archive('t_root', 'sales', { note: 'Klien batal' }, actor, split(), run)
    expect(result.archived).toEqual([{ id: 't_root', from: 'todo' }, { id: 't_s2', from: 'ready' }, { id: 't_s3', from: 'todo' }])
    expect(calls.map((call) => call.args)).toEqual([
      ['kanban', '--board', 'sales', 'comment', 't_root', '[Diarsipkan oleh Fardan (PM)] Klien batal Subtugas yang belum selesai ikut diarsipkan: t_s2, t_s3.', '--author', 'Fardan (PM)'],
      ['kanban', '--board', 'sales', 'archive', 't_root', 't_s3', 't_s2'],
    ])
    expect(calls.map((call) => call.options?.logAs)).toEqual(['hermes kanban --board sales comment t_root', 'hermes kanban --board sales archive t_root t_s3 t_s2'])
  })

  it('archives a continued card alone, and a finished card with nothing waiting on it', async () => {
    const continued = board([['t_orig', 'done'], ['t_next', 'review'], ['t_other', 'ready']], [['t_orig', 't_next'], ['t_other', 't_next']])
    const { calls, run } = recorder()
    expect((await archive('t_next', undefined, { cascade: false }, actor, continued, run)).archived).toEqual([{ id: 't_next', from: 'review' }])
    expect((await archive('t_orig', undefined, {}, actor, board([['t_orig', 'done'], ['t_next', 'running']], [['t_orig', 't_next']]), run)).archived).toEqual([{ id: 't_orig', from: 'done' }])
    expect(calls.map((call) => call.args)).toEqual([
      ['kanban', 'comment', 't_next', '[Diarsipkan oleh Fardan (PM)]', '--author', 'Fardan (PM)'],
      ['kanban', 'archive', 't_next'],
      ['kanban', 'comment', 't_orig', '[Diarsipkan oleh Fardan (PM)]', '--author', 'Fardan (PM)'],
      ['kanban', 'archive', 't_orig'],
    ])
  })

  it('waits for a running agent, on the card or a subtask going with it', async () => {
    const { calls, run } = recorder()
    await expect(archive('t_1', 'sales', {}, actor, board([['t_1', 'running']]), run)).rejects.toMatchObject({ status: 409, message: 'Tunggu proses agent selesai sebelum mengarsipkan kartu ini.' })
    const busy = board([['t_root', 'todo'], ['t_s1', 'running']], [['t_s1', 't_root']])
    await expect(archive('t_root', 'sales', {}, actor, busy, run)).rejects.toMatchObject({ status: 409 })
    expect(calls).toEqual([])
  })

  it('refuses a subtask its card still waits on: Hermes would start the card without its result', async () => {
    const { calls, run } = recorder()
    const error = await archive('t_s2', 'sales', {}, actor, split(), run).catch((caught: unknown) => caught) as WriteError
    expect(error.status).toBe(409)
    expect(error.message).toContain('"Kartu t_root" masih menunggu hasil kartu ini')
    expect(calls).toEqual([])
  })

  it('refuses unknown and already archived cards, and bounds the note', async () => {
    const { calls, run } = recorder()
    await expect(archive('t_x', 'sales', {}, actor, split(), run)).rejects.toMatchObject({ status: 404 })
    await expect(archive('t_old', 'sales', {}, actor, board([['t_old', 'archived']]), run)).rejects.toMatchObject({ status: 409, message: 'Kartu ini sudah diarsipkan.' })
    await expect(archive('t_s1', 'sales', { note: 'x'.repeat(4001) }, actor, split(), run)).rejects.toMatchObject({ status: 400 })
    expect(calls).toEqual([])
  })

  it('orders any set so waiting cards go first', () => {
    expect(archiveOrder(['t_s2', 't_s3', 't_root'], split())).toEqual(['t_root', 't_s3', 't_s2'])
    expect(archiveOrder(['t_a'], board([['t_a', 'ready']]))).toEqual(['t_a'])
  })
})

describe('unarchive', () => {
  it('restores through Hermes\' Python with the statuses Naya kept, and returns what came back', async () => {
    const { calls, run } = recorder(['{"restored": [{"id": "t_root", "status": "todo"}, {"id": "t_s2", "status": "ready"}]}\n'])
    const result = await unarchive('t_root', 'sales', { note: 'Klien jadi', from: { t_root: 'todo', t_s2: 'running', '--x': 'done', t_s3: 'hacked' } }, actor, run)
    expect(result.restored).toEqual([{ id: 't_root', status: 'todo' }, { id: 't_s2', status: 'ready' }])
    expect(calls.map((call) => [call.file, ...call.args])).toEqual([
      [HERMES_PYTHON, '-I', '-c', UNARCHIVE_SCRIPT, 't_root', 'sales', 'Fardan (PM)', '[Dipulihkan oleh Fardan (PM)] Klien jadi', '{"t_root":"todo","t_s2":"running"}'],
    ])
    expect(calls[0]!.options).toMatchObject({ timeoutMs: WRITE_TIMEOUT_MS, logAs: 'hermes kanban --board sales unarchive t_root' })
    expect(UNARCHIVE_SCRIPT).toContain('kb._parents_satisfied')
  })

  it('keeps the status Hermes refused with, and reports anything else as Hermes failing', async () => {
    const failing = (stderr: string): Run => async () => { throw Object.assign(new Error('exit 1'), { stderr }) }
    await expect(unarchive('t_1', undefined, {}, actor, failing('Traceback\n409 Kartu ini tidak sedang diarsipkan.\n'))).rejects.toMatchObject({ status: 409, message: 'Kartu ini tidak sedang diarsipkan.' })
    await expect(unarchive('t_1', undefined, {}, actor, failing('404 Kartu sudah tidak ada.'))).rejects.toMatchObject({ status: 404 })
    await expect(unarchive('t_1', undefined, {}, actor, failing('sqlite3.OperationalError: database is locked'))).rejects.toMatchObject({ status: 502, message: 'Hermes menolak: sqlite3.OperationalError: database is locked' })
    await expect(unarchive('t_1', undefined, {}, actor, recorder(['not json']).run)).rejects.toMatchObject({ status: 502 })
  })

  it('keeps only known statuses of task ids', () => {
    expect(archivedFrom({ t_1: 'review', t_2: 'archived', t_3: 4, 'a b': 'done' })).toEqual({ t_1: 'review' })
    expect([archivedFrom(null), archivedFrom(['t_1']), archivedFrom('done')]).toEqual([{}, {}, {}])
  })
})

describe('delete', () => {
  const archived = () => board([['t_old', 'archived'], ['t_live', 'review']])
  /** Hermes' run that fails `archive --rm` (and the restore when `restore` fails too), recording every call. */
  const failingDelete = (restore: 'works' | 'fails') => {
    const calls: { file: string; args: string[] }[] = []
    const run: Run = async (file, args) => {
      calls.push({ file, args })
      if (args.includes('--rm')) throw Object.assign(new Error('exit 1'), { stderr: 'database is locked\n' })
      if (file === HERMES_PYTHON && restore === 'fails') throw Object.assign(new Error('exit 1'), { stderr: 'sqlite3.OperationalError: disk I/O error' })
      return file === HERMES_PYTHON ? '{"restored": [{"id": "t_fin", "status": "done"}]}' : ''
    }
    return { calls, run }
  }

  it('deletes an archived card for good, then the attachments Hermes leaves behind', async () => {
    const { calls, run } = recorder()
    expect(await removeCard('t_old', 'sales', archived(), 2, run)).toEqual({ title: 'Kartu t_old', attachments: 2, previousStatus: 'archived' })
    expect(calls.map((call) => [call.file, ...call.args])).toEqual([
      ['hermes', 'kanban', '--board', 'sales', 'archive', '--rm', 't_old'],
      [HERMES_PYTHON, '-I', '-c', ATTACHMENTS_CLEANUP_SCRIPT, 't_old', 'sales'],
    ])
    expect(calls.map((call) => call.options?.logAs)).toEqual(['hermes kanban --board sales archive --rm t_old', 'hermes kanban --board sales attachments-cleanup t_old'])
  })

  it('skips the clean-up without attachments, runs it when the count is unknown, and survives it failing', async () => {
    const none = recorder()
    await removeCard('t_old', undefined, archived(), 0, none.run)
    expect(none.calls.map((call) => call.args)).toEqual([['kanban', 'archive', '--rm', 't_old']])
    const unknown = recorder()
    await removeCard('t_old', undefined, archived(), null, unknown.run)
    expect(unknown.calls).toHaveLength(2)
    const warn = console.warn
    console.warn = () => undefined
    try {
      const run: Run = async (file) => { if (file === HERMES_PYTHON) throw Object.assign(new Error('exit 1'), { stderr: 'PermissionError' }); return '' }
      await expect(removeCard('t_old', undefined, archived(), 1, run)).resolves.toMatchObject({ title: 'Kartu t_old' })
    } finally {
      console.warn = warn
    }
  })

  it('deletes a done card straight from Selesai: archived first (Hermes deletes archived cards only), then deleted and cleaned up', async () => {
    const { calls, run } = recorder()
    const finished = board([['t_fin', 'done']])
    expect(await removeCard('t_fin', 'sales', finished, 1, run)).toEqual({ title: 'Kartu t_fin', attachments: 1, previousStatus: 'done' })
    expect(calls.map((call) => [call.file, ...call.args])).toEqual([
      ['hermes', 'kanban', '--board', 'sales', 'archive', 't_fin'],
      ['hermes', 'kanban', '--board', 'sales', 'archive', '--rm', 't_fin'],
      [HERMES_PYTHON, '-I', '-c', ATTACHMENTS_CLEANUP_SCRIPT, 't_fin', 'sales'],
    ])
    expect(calls.map((call) => call.options?.logAs)).toEqual(['hermes kanban --board sales archive t_fin', 'hermes kanban --board sales archive --rm t_fin', 'hermes kanban --board sales attachments-cleanup t_fin'])
  })

  it('deletes a done card whose cards that used it are done or archived too', async () => {
    const { calls, run } = recorder()
    // t_fin was continued by t_next (done) and is a subtask of t_root (archived).
    const finished = board([['t_fin', 'done'], ['t_next', 'done'], ['t_root', 'archived']], [['t_fin', 't_next'], ['t_fin', 't_root']])
    await expect(removeCard('t_fin', undefined, finished, 0, run)).resolves.toMatchObject({ previousStatus: 'done' })
    expect(calls.map((call) => call.args)).toEqual([['kanban', 'archive', 't_fin'], ['kanban', 'archive', '--rm', 't_fin']])
  })

  it('refuses a card another card still uses, naming that card and its status', async () => {
    const { calls, run } = recorder()
    // A finished card continued to design, whose requirement card is still with the agent.
    const continued = board([['t_fin', 'done'], ['t_next', 'ready']], [['t_fin', 't_next']])
    continued.cards.get('t_next')!.title = 'Design requirement:   Dashboard\nadmin'
    const error = await removeCard('t_fin', 'sales', continued, 0, run).catch((caught: unknown) => caught) as WriteError
    expect(error).toBeInstanceOf(WriteError)
    expect(error.status).toBe(409)
    expect(error.message).toBe('Kartu tidak bisa dihapus karena masih dipakai oleh kartu aktif "Design requirement: Dashboard admin" (#t_next, Siap). Selesaikan atau arsipkan kartu tersebut terlebih dulu.')
    // A done subtask its split card still waits on, and an archived card that something still uses.
    const split = board([['t_s1', 'done'], ['t_root', 'todo']], [['t_s1', 't_root']])
    await expect(removeCard('t_s1', 'sales', split, 0, run)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('"Kartu t_root" (#t_root, Antri)') })
    const old = board([['t_old', 'archived'], ['t_next', 'review']], [['t_old', 't_next']])
    await expect(removeCard('t_old', 'sales', old, 0, run)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('(#t_next, Menunggu review)') })
    expect(calls).toEqual([])
  })

  it('names up to three of the cards that still use it, then says how many more', async () => {
    const { calls, run } = recorder()
    const busy = board(
      [['t_fin', 'done'], ['t_a', 'todo'], ['t_b', 'ready'], ['t_c', 'running'], ['t_d', 'review'], ['t_e', 'done']],
      [['t_fin', 't_a'], ['t_fin', 't_b'], ['t_fin', 't_c'], ['t_fin', 't_d'], ['t_fin', 't_e']],
    )
    await expect(removeCard('t_fin', 'sales', busy, 0, run)).rejects.toMatchObject({
      status: 409,
      message: 'Kartu tidak bisa dihapus karena masih dipakai oleh 4 kartu aktif ("Kartu t_a" #t_a, "Kartu t_b" #t_b, "Kartu t_c" #t_c dan 1 lainnya). Selesaikan atau arsipkan kartu tersebut terlebih dulu.',
    })
    const two = board([['t_fin', 'done'], ['t_a', 'todo'], ['t_b', 'blocked']], [['t_fin', 't_a'], ['t_fin', 't_b']])
    two.cards.get('t_b')!.title = 'x'.repeat(120)
    const error = await removeCard('t_fin', 'sales', two, 0, run).catch((caught: unknown) => caught) as WriteError
    expect(error.message).toBe(`Kartu tidak bisa dihapus karena masih dipakai oleh 2 kartu aktif ("Kartu t_a" #t_a, "${'x'.repeat(79)}…" #t_b). Selesaikan atau arsipkan kartu tersebut terlebih dulu.`)
    expect(calls).toEqual([])
  })

  it('puts a done card back in done when Hermes archives it but cannot delete it', async () => {
    const { calls, run } = failingDelete('works')
    const error = await removeCard('t_fin', 'sales', board([['t_fin', 'done']]), 2, run).catch((caught: unknown) => caught) as WriteError
    expect(error).toBeInstanceOf(WriteError)
    expect(error.status).toBe(502)
    expect(error.message).toBe('Kartu belum terhapus dan tetap di kolom Selesai (Hermes menolak: database is locked). Coba lagi sebentar lagi.')
    expect(calls.map((call) => [call.file, ...call.args])).toEqual([
      ['hermes', 'kanban', '--board', 'sales', 'archive', 't_fin'],
      ['hermes', 'kanban', '--board', 'sales', 'archive', '--rm', 't_fin'],
      [HERMES_PYTHON, '-I', '-c', UNARCHIVE_SCRIPT, 't_fin', 'sales', 'Naya', DELETE_UNDONE_NOTE, '{"t_fin":"done"}'],
    ])
  })

  it('says the card waits in Arsip when it can be neither deleted nor put back', async () => {
    const { calls, run } = failingDelete('fails')
    const log = console.error
    console.error = () => undefined
    try {
      await expect(removeCard('t_fin', undefined, board([['t_fin', 'done']]), 0, run)).rejects.toMatchObject({
        status: 502,
        message: 'Kartu belum terhapus dan sekarang ada di kolom Arsip (Hermes menolak: database is locked). Hapus lagi dari kolom Arsip, atau pulihkan.',
      })
    } finally {
      console.error = log
    }
    expect(calls).toHaveLength(3)
  })

  it('only deletes archived and done cards', async () => {
    const { calls, run } = recorder()
    for (const status of ['triage', 'todo', 'ready', 'running', 'review', 'blocked', 'scheduled']) {
      await expect(removeCard('t_live', 'sales', board([['t_live', status]]), 0, run)).rejects.toMatchObject({ status: 409, message: 'Arsipkan kartu ini dulu sebelum menghapusnya.' })
    }
    await expect(removeCard('t_gone', 'sales', archived(), 0, run)).rejects.toMatchObject({ status: 404, message: 'Kartu sudah tidak ada.' })
    expect(calls).toEqual([])
  })
})
