import { describe, expect, it } from 'bun:test'
import { createInstruction, HERMES_PYTHON, REREVIEW_SCRIPT, review, REVIEW_NOTE, WRITE_TIMEOUT_MS, WriteError, type Actor } from './kanban-write.js'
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
