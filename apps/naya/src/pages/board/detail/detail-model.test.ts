import { describe, expect, it } from 'vitest'
import { AUTO } from '../../../checklist-pic.ts'
import type { Member } from '../../../types.ts'
import {
  agentDeliverable, blockedNote, breadcrumbOf, canContinue, canRejectCard, canRetryCard, checklistProgress, COMMENT_PREVIEW_MAX, decisionMessage, eventDetailText, eventLabel,
  instructionIsLong, mayAssign, mayDecide, NO_ONE, payloadObject, picFromSelect, picName, picSelectOptions, picSelectValue, relatedLabel, resolveResult, reviewFirst, runLabel,
} from './detail-model.ts'

const member = (id: string, name: string, pool: Member['pool'], presence: Member['presence'] = 'standby', load = 0): Member => ({ id, name, team: null, lead: null, pool, presence, userId: null, load })

describe('who may do what', () => {
  it('lets only a reviewer reject a card, and only while it is not blocked, done or archived', () => {
    expect(canRejectCard(true, 'review')).toBe(true)
    expect(canRejectCard(true, 'todo')).toBe(true)
    for (const status of ['blocked', 'done', 'archived']) expect(canRejectCard(true, status)).toBe(false)
    expect(canRejectCard(false, 'review')).toBe(false)
  })

  it('lets only a reviewer answer a blocked card', () => {
    expect(canRetryCard(true, 'blocked')).toBe(true)
    expect(canRetryCard(true, 'review')).toBe(false)
    expect(canRetryCard(false, 'blocked')).toBe(false) // an Employee: "Menunggu arahan PM/Admin"
  })

  it('lets a reviewer or an instructor assign', () => {
    expect(mayAssign({ review: true, instruct: false })).toBe(true)
    expect(mayAssign({ review: false, instruct: true })).toBe(true)
    expect(mayAssign({ review: false, instruct: false })).toBe(false)
  })

  it('decides an item for its PIC, for the team on an unassigned team item, and for any reviewer', () => {
    const who = { employeeId: 'e-ayu', canReview: false, group: null, myPool: 'design' as const }
    expect(mayDecide({ picEmployeeId: 'e-ayu' }, who)).toBe(true)
    expect(mayDecide({ picEmployeeId: 'e-raka' }, who)).toBe(false)
    expect(mayDecide({ picEmployeeId: null }, who)).toBe(false)
    expect(mayDecide({ picEmployeeId: null }, { ...who, group: 'design' })).toBe(true)
    expect(mayDecide({ picEmployeeId: null }, { ...who, group: 'development' })).toBe(false)
    expect(mayDecide({ picEmployeeId: 'e-raka' }, { ...who, canReview: true })).toBe(true)
  })

  it('offers to continue only a done card that has not continued from another, and has a next step', () => {
    const next = { step: 'design' as const, pic: null, suggested: null }
    expect(canContinue({ status: 'done', continuesFrom: null, next }, true)).toBe(true)
    expect(canContinue({ status: 'done', continuesFrom: null, next }, false)).toBe(false)
    expect(canContinue({ status: 'review', continuesFrom: null, next }, true)).toBe(false)
    expect(canContinue({ status: 'done', continuesFrom: 't_1', next }, true)).toBe(false)
    expect(canContinue({ status: 'done', continuesFrom: null, next: { ...next, step: 'none' } }, true)).toBe(false)
  })
})

describe('layout and words', () => {
  it('puts the checklist first for review and done cards only', () => {
    expect(reviewFirst('review')).toBe(true)
    expect(reviewFirst('done')).toBe(true)
    for (const status of ['todo', 'ready', 'running', 'blocked']) expect(reviewFirst(status)).toBe(false)
  })

  it('folds an instruction only when it is longer than two lines', () => {
    expect(instructionIsLong(undefined)).toBe(false)
    expect(instructionIsLong('Singkat.')).toBe(false)
    expect(instructionIsLong('a\nb')).toBe(false)
    expect(instructionIsLong('a\nb\nc')).toBe(true)
    expect(instructionIsLong('x'.repeat(141))).toBe(true)
  })

  it('words the checklist progress: 0/N selesai, N/M, all done (G-08)', () => {
    expect(checklistProgress([{ status: 'in_progress' }, { status: 'in_progress' }]).label).toBe('0/2 selesai')
    expect(checklistProgress([{ status: 'done' }, { status: 'feedback' }, { status: 'in_progress' }]).label).toBe('1/3')
    expect(checklistProgress([{ status: 'done' }, { status: 'done' }]).label).toBe('2/2 · Semua item selesai')
    expect(checklistProgress([])).toEqual({ done: 0, total: 0, label: '0/0 selesai' })
  })

  it('tells what a decision did: the card outcome when it moved, else that it was saved or taken back', () => {
    expect(decisionMessage('approve', 'done')).toBe('Semua item Selesai. Kartu ditandai selesai.')
    expect(decisionMessage('changes', 'feedback')).toContain('Feedback dikirim ke agent')
    expect(decisionMessage('reject', 'rejected')).toContain('Kartu ditolak')
    expect(decisionMessage('wait', 'done')).toContain('Keputusan tersimpan')
    expect(decisionMessage(undefined, 'in_progress')).toBe('Keputusan dibatalkan.')
  })

  it('names Hermes events and runs, and falls back to the raw word for an unknown one', () => {
    expect(eventLabel('created')).toBe('Kartu dibuat')
    expect(eventLabel('brand_new_kind')).toBe('brand_new_kind')
    expect(runLabel('timed_out')).toBe('Kehabisan waktu')
    expect(runLabel('weird')).toBe('weird')
    expect(runLabel(undefined)).toBeUndefined()
  })

  it('reads the last BLOCKED note, and nothing when there is none', () => {
    expect(blockedNote([{ body: 'catatan biasa' }])).toBeUndefined()
    expect(blockedNote([{ body: 'BLOCKED: pertama' }, { body: 'lain' }, { body: 'BLOCKED: kedua' }])).toBe('kedua')
    expect(blockedNote([])).toBeUndefined()
  })

  it('writes the breadcrumb and the related-card label', () => {
    expect(breadcrumbOf({ board: 'riset', id: 't_9' })).toBe('riset / #t_9')
    expect(breadcrumbOf({ board: undefined, id: 't_9' })).toBe('default / #t_9')
    expect(breadcrumbOf({ board: 'riset', id: '' })).toBe('riset / tanpa id')
    expect(relatedLabel('t_1', () => 'Judul')).toBe('Judul')
    expect(relatedLabel('t_1', () => undefined)).toBe('#t_1')
    expect(relatedLabel('t_1')).toBe('#t_1')
  })
})

describe('PIC select', () => {
  const people = [member('e-1', 'Zara', 'design', 'working', 3), member('e-2', 'Adi', 'design', 'standby', 1), member('e-3', 'Eko', null)]

  it('starts with "Otomatis" when there is an auto pool, else "Belum ada"', () => {
    expect(picSelectOptions(people, { autoPool: 'design' })[0]).toMatchObject({ value: AUTO })
    expect(picSelectOptions(people, {})[0]).toMatchObject({ value: NO_ONE, label: 'Belum ada' })
  })

  it('groups members by team, most available first, with the rest under "Lainnya"', () => {
    const options = picSelectOptions(people, {})
    expect(options.slice(1).map((option) => [option.group, option.value])).toEqual([['Designer', 'e-2'], ['Designer', 'e-1'], ['Lainnya', 'e-3']])
  })

  it('maps values both ways: nobody and auto are null', () => {
    expect(picSelectValue(null, 'design')).toBe(AUTO)
    expect(picSelectValue(null)).toBe(NO_ONE)
    expect(picSelectValue('e-1', 'design')).toBe('e-1')
    expect(picFromSelect(AUTO)).toBeNull()
    expect(picFromSelect(NO_ONE)).toBeNull()
    expect(picFromSelect('e-1')).toBe('e-1')
  })

  it('names the PIC: a person, a team, the auto pool, or nobody', () => {
    expect(picName({ pic: 'e-2', group: null, pool: 'design' }, people)).toBe('Adi')
    expect(picName({ pic: null, group: 'design', pool: 'design' }, people)).toBe('Semua Designer')
    expect(picName({ pic: null, group: null, pool: 'design' }, people)).toContain('otomatis')
    expect(picName({ pic: null, group: null, pool: null as never }, people)).toBeUndefined()
  })
})

/** The office names, as useAgentName gives them. */
const agentName = (id: string | undefined) => ({ default: 'Asisten Umum', 'naya-2a': 'Penulis Proposal' } as Record<string, string>)[id ?? ''] ?? id ?? 'agent'

describe('Riwayat: event details (Temuan #3)', () => {
  it('reads the JSON payload the bridge sends instead of showing it raw', () => {
    // The bridge's own test expects this detail (apps/hermes-bridge task-detail.test.ts).
    expect(eventDetailText('claimed', '{"profile":"default"}', agentName)).toBe('Asisten Umum')
    expect(eventDetailText('handoff', '{"profile":"naya-2a","status":"review","summary":"Draf siap"}', agentName)).toBe('Agent: Penulis Proposal · Status: Menunggu review · Ringkasan: Draf siap')
    expect(eventDetailText('blocked', '{"reason":"Butuh akses API","run_id":7}', agentName)).toBe('Alasan: Butuh akses API')
    expect(eventDetailText('retried', '{"note":"Coba lagi","error":"Timeout","outcome":"timed_out"}', agentName)).toBe('Hasil: Kehabisan waktu · Catatan: Coba lagi · Kesalahan: Timeout')
    expect(eventDetailText('moved', '{"from":"todo","to":"running"}', agentName)).toBe('Dari Antri ke Dikerjakan')
    expect(eventDetailText('created', '{"created_by":"Raka Pratama (Owner)","priority":2}', agentName)).toBe('Oleh: Raka Pratama (Owner) · priority: 2')
  })

  it('reads a payload the bridge cut at 400 characters, ending the cut text with "…"', () => {
    const cut = JSON.stringify({ profile: 'default', reason: `Butuh dokumentasi ${'x'.repeat(500)}` }).slice(0, 400)
    expect(() => JSON.parse(cut)).toThrow()
    expect(payloadObject(cut)).toMatchObject({ profile: 'default' })
    const text = eventDetailText('blocked', cut, agentName)!
    expect(text).toMatch(/^Agent: Asisten Umum · Alasan: Butuh dokumentasi x+…$/)
    expect(text).not.toContain('{')
  })

  it('keeps plain text as it came (the claim still by the agent\'s name), and shows nothing for an empty payload', () => {
    expect(eventDetailText('created', 'Raka Pratama', agentName)).toBe('Raka Pratama')
    expect(eventDetailText('claimed', 'naya-2a', agentName)).toBe('Penulis Proposal')
    expect(eventDetailText('blocked', 'Menunggu {jawaban} PIC', agentName)).toBe('Menunggu {jawaban} PIC')
    expect(eventDetailText('created', '{}', agentName)).toBeUndefined()
    expect(eventDetailText('created', '{"task_id":"t_1","nested":{"a":1}}', agentName)).toBeUndefined()
    expect(eventDetailText('created', '  ', agentName)).toBeUndefined()
    expect(eventDetailText('created', undefined, agentName)).toBeUndefined()
    expect(eventDetailText('created', '["a","b"]', agentName)).toBe('["a","b"]')
  })
})

describe('Hasil Kerja: the agent\'s work, not the approval (Temuan #2)', () => {
  const DOC = '## Proposal\n\nIsi **lengkap** proposal dengan tabel biaya.'
  const comments = [
    { author: 'naya-core', body: 'Dipecah oleh Naya Core menjadi 2 subtugas.' },
    { author: 'naya-2a', body: DOC },
    { author: 'Raka Pratama (Owner)', body: 'Sudah saya cek, oke.' },
    { author: 'naya', body: 'BLOCKED: [Ditolak oleh Raka] kurang data' },
  ]

  it('finds the deliverable by the bridge\'s rule: an agent comment, not a person, a planning note or a BLOCKED note', () => {
    expect(agentDeliverable(comments)?.body).toBe(DOC)
    expect(agentDeliverable([{ author: 'Raka Pratama (Owner)', body: 'Catatan' }, { author: '', body: 'tanpa penulis' }, { author: 'naya-2a', body: '   ' }])).toBeUndefined()
  })

  it('shows the agent\'s work when the result is only the approval sentence (after approval)', () => {
    expect(resolveResult({ result: 'Disetujui oleh Raka Pratama (Owner): Semua 3 item checklist Selesai.', comments })).toEqual({ text: DOC, fromComment: true, truncated: false })
    expect(resolveResult({ result: 'disetujui oleh Raka', comments: [] })).toBeUndefined()
  })

  it('shows the agent\'s work when the result is empty or says less, and the result when it says more', () => {
    expect(resolveResult({ result: undefined, comments })?.text).toBe(DOC)
    expect(resolveResult({ result: 'Hasil diserahkan untuk review.', comments })?.text).toBe(DOC)
    const full = `${DOC}\n\nLampiran: rincian biaya per modul dan jadwal kerja.`
    expect(resolveResult({ result: full, comments })).toEqual({ text: full, fromComment: false, truncated: false })
    expect(resolveResult({ result: 'Ringkasan.', comments: [] })).toEqual({ text: 'Ringkasan.', fromComment: false, truncated: false })
    expect(resolveResult(null)).toBeUndefined()
  })

  it('marks a deliverable the detail cut at 4,000 characters (the download has it whole)', () => {
    const long = { author: 'naya-2a', body: 'a'.repeat(COMMENT_PREVIEW_MAX) }
    expect(resolveResult({ result: 'Disetujui oleh Raka Pratama (Owner)', comments: [long] })).toMatchObject({ fromComment: true, truncated: true })
  })
})
