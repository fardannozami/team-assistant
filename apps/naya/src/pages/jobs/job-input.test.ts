// The Job Analyzer's input checks against the API's own schemas. nayaJob*Schema (and zod with it) are imported
// HERE ONLY: the pages use job-input.ts, so the production bundle stays free of zod (R-F6 #7).
import { NAYA_JOB_FIELDS, nayaJobFieldsSchema, nayaJobImportSchema, nayaJobSchema, nayaJobUpdateSchema } from '@repo/shared'
import { describe, expect, it } from 'vitest'
import { FIELD_GROUPS } from './job-labels.ts'
import { batches, canReanalyze, clampFields, cutNotice, IMPORT_BATCH, importSummary, importWouldEmpty, JOB_FIELD_MAX, jobUrlError, normalizeJobUrl, prepareImport, REANALYZE_BLOCKED, sentDatePatch, withoutNulls, workspaceJobs } from './job-input.ts'
import type { Job, JobFields } from './job-model.ts'

const long = (length: number) => 'a'.repeat(length)
const CHOICE_FIELDS = ['budgetType', 'payVerified']

describe('field limits (Temuan #5)', () => {
  it('gives every text field of the form the limit nayaJobFieldsSchema has: at the limit passes, one more is a 400', () => {
    const textFields = NAYA_JOB_FIELDS.filter((key) => !CHOICE_FIELDS.includes(key))
    expect(Object.keys(JOB_FIELD_MAX).sort()).toEqual([...textFields].sort())
    for (const key of textFields) {
      const max = JOB_FIELD_MAX[key as keyof JobFields]!
      expect(nayaJobFieldsSchema.safeParse({ [key]: long(max) }).success, `${key} at ${max}`).toBe(true)
      expect(nayaJobFieldsSchema.safeParse({ [key]: long(max + 1) }).success, `${key} at ${max + 1}`).toBe(false)
    }
  })

  it('caps the six client and competition counts at 50 in the form (they had the 100 default before)', () => {
    const fields = FIELD_GROUPS.flatMap((group) => group.fields)
    for (const key of ['hireRate', 'rating', 'posted', 'proposals', 'interviewing', 'invites']) expect(fields.find((field) => field.key === key)?.max, key).toBe(50)
  })

  it('cuts what is too long, names it, and leaves the rest alone; the result passes the schema', () => {
    const { fields, cut } = clampFields({ title: long(350), desc: `${long(20_010)}  `, hireRate: '72%', rating: long(60), budgetType: 'Hourly' })
    expect(cut).toEqual(['title', 'desc', 'rating'])
    expect(fields.title).toHaveLength(300)
    expect(fields.desc).toHaveLength(20_000)
    expect(fields.rating).toHaveLength(50)
    expect(fields.hireRate).toBe('72%')
    expect(fields.budgetType).toBe('Hourly')
    expect(nayaJobFieldsSchema.safeParse(fields).success).toBe(true)
    expect(cutNotice(cut)).toBe('Dipotong ke batas maksimal: Judul lowongan (300 karakter), Deskripsi lowongan (20.000 karakter), Rating klien (50 karakter).')
    expect(cutNotice([])).toBeUndefined()
  })

  it('counts the length after trimming, as the schema does', () => {
    const padded = `   ${long(50)}   `
    expect(nayaJobFieldsSchema.safeParse({ hireRate: padded }).success).toBe(true)
    expect(clampFields({ hireRate: padded }).cut).toEqual([])
  })
})

describe('job link (Temuan #6)', () => {
  it('adds https:// to a link typed without a scheme, and leaves http(s) links and an empty box as they are', () => {
    expect(normalizeJobUrl('  www.upwork.com/jobs/~01abc  ')).toBe('https://www.upwork.com/jobs/~01abc')
    expect(normalizeJobUrl('upwork.com/jobs/~01abc')).toBe('https://upwork.com/jobs/~01abc')
    expect(normalizeJobUrl('//contra.com/p/1')).toBe('https://contra.com/p/1')
    expect(normalizeJobUrl('http://example.com/a')).toBe('http://example.com/a')
    expect(normalizeJobUrl('HTTPS://Example.com/a')).toBe('HTTPS://Example.com/a')
    expect(normalizeJobUrl('   ')).toBe('')
    expect(normalizeJobUrl('ftp://files.example.com/job')).toBe('ftp://files.example.com/job')
  })

  it('accepts only what the schema accepts, with an Indonesian reason otherwise', () => {
    const accepted = ['https://www.upwork.com/jobs/~01abc', 'http://contra.com/p/1?ref=x', normalizeJobUrl('www.upwork.com/jobs/~01abc')]
    for (const url of accepted) {
      expect(jobUrlError(url), url).toBeUndefined()
      expect(nayaJobSchema.safeParse({ jobUrl: url }).success, url).toBe(true)
    }
    expect(jobUrlError('')).toBeUndefined()
    expect(jobUrlError('ftp://files.example.com/job')).toBe('Tautan harus diawali http:// atau https://.')
    expect(jobUrlError('https://www.upwork.com/jobs/ abc')).toBe('Tautan tidak boleh berisi spasi.')
    expect(jobUrlError('https://upwork')).toMatch(/^Tautan tidak valid\. Contoh: https:\/\/www\.upwork\.com/)
    expect(jobUrlError(`https://upwork.com/${long(2000)}`)).toBe('Tautan terlalu panjang (maks. 2.000 karakter).')
    // What the API refuses is refused here too.
    for (const url of ['ftp://files.example.com/job', 'https://www.upwork.com/jobs/ abc', `https://upwork.com/${long(2000)}`]) expect(nayaJobSchema.safeParse({ jobUrl: url }).success, url).toBe(false)
  })
})

describe('tracking date (Temuan #4)', () => {
  it('sends the date only when it changed, and null only when a filled date was emptied', () => {
    expect(sentDatePatch('', '')).toEqual({})
    expect(sentDatePatch('2026-12-08', '2026-12-08')).toEqual({})
    expect(sentDatePatch('2026-12-09', '2026-12-08')).toEqual({ sentDate: '2026-12-09' })
    expect(sentDatePatch('2026-12-09', '')).toEqual({ sentDate: '2026-12-09' })
    expect(sentDatePatch('', '2026-12-08')).toEqual({ sentDate: null })
    for (const patch of [sentDatePatch('', '2026-12-08'), sentDatePatch('2026-12-09', '')]) expect(nayaJobUpdateSchema.safeParse({ proposalStatus: 'Sent', ...patch }).success).toBe(true)
  })
})

describe('Analisis ulang on imported records (edge case 409)', () => {
  const job = (over: Partial<Job>) => ({ externalId: null, result: null, pageText: null, jobUrl: null, fields: {}, ...over }) as Pick<Job, 'externalId' | 'result' | 'pageText' | 'jobUrl' | 'fields'>
  const imported = { criteria: [], redFlags: [], questions: [], imported: true }

  it('is refused for an imported record with no link, page text or field, as jobs.ts retry does', () => {
    expect(canReanalyze(job({ externalId: 'old-1', result: imported }))).toBe(false)
    expect(canReanalyze(job({ externalId: 'old-1' }))).toBe(false)
    expect(canReanalyze(job({ result: imported }))).toBe(false)
    expect(REANALYZE_BLOCKED).toContain('Data impor ini tidak punya isi lowongan')
  })

  it('is allowed when the imported record has something to read, and for every job made here', () => {
    expect(canReanalyze(job({ externalId: 'old-1', result: imported, fields: { title: 'Desain' } }))).toBe(true)
    expect(canReanalyze(job({ externalId: 'old-1', jobUrl: 'https://www.upwork.com/jobs/~01' }))).toBe(true)
    expect(canReanalyze(job({ externalId: 'old-1', pageText: 'Teks halaman' }))).toBe(true)
    expect(canReanalyze(job({}))).toBe(true)
  })
})

describe('Impor JSON (Temuan #1)', () => {
  /** A row as GET /naya/jobs/export sends it: every column, nulls included, `externalId` null for a job made here. */
  const exportedRow = (id: string, over: Record<string, unknown> = {}) => ({
    id, externalId: null, platform: 'Upwork', jobUrl: null, status: 'done', error: null, title: null, score: null, decision: null, winChance: null, goal: 2,
    pageText: null, fields: { budget: '$30' }, extra: null, result: null, analysis: null, proposalText: null, proposalStatus: 'Sent', proposalFormat: null,
    sentDate: null, tag: null, createdAt: '2026-12-10T03:00:00.000Z', startedAt: null, finishedAt: null, updatedAt: '2026-12-10T03:05:00.000Z', ...over,
  })
  const parses = (proposals: unknown[]) => nayaJobImportSchema.safeParse({ proposals })

  it('drops every null (the schema has optional, not nullable), at any depth', () => {
    expect(withoutNulls({ a: null, b: 1, c: { d: null, e: [null, 'x'] }, f: undefined })).toEqual({ b: 1, c: { e: ['x'] } })
    // The raw export is refused by the API: the reason for the 400.
    expect(parses([exportedRow('8f1e…', { title: null })]).success).toBe(false)
    const { proposals } = prepareImport([exportedRow('8f1e4b1c-0000-4000-8000-000000000001')])
    expect(parses(proposals).success).toBe(true)
    expect(JSON.stringify(proposals)).not.toContain('null')
    expect(proposals[0]).toMatchObject({ id: '8f1e4b1c-0000-4000-8000-000000000001', status: 'Sent', fields: { budget: '$30' } })
  })

  it('maps the old field names as before (externalId, proposalFormat, proposalStatus, a numeric score)', () => {
    const { proposals } = prepareImport([
      { id: 'old-1', title: 'Lama', status: 'Hired', format: 'Format A - Problem-First', score: 77 },
      exportedRow('row-2', { externalId: 'old-2', proposalFormat: 'Format B - Portfolio-Led', proposalStatus: 'Interview', score: 81 }),
    ])
    expect(proposals[0]).toMatchObject({ id: 'old-1', status: 'Hired', format: 'Format A - Problem-First', score: { total: 77 } })
    expect(proposals[1]).toMatchObject({ id: 'old-2', status: 'Interview', format: 'Format B - Portfolio-Led', score: { total: 81 } })
    expect(parses(proposals).success).toBe(true)
  })

  it('gives a record without an id a stable one instead of id: "", and counts it', () => {
    const record = { title: 'Tanpa id', status: 'Sent' }
    const first = prepareImport([record, { ...record, id: '' }, { ...record, id: '   ' }, { ...record, id: long(101) }])
    expect(first.generatedIds).toBe(4)
    for (const item of first.proposals) expect(item.id).toMatch(/^import-[0-9a-f]{16}$/)
    expect(parses(first.proposals).success).toBe(true)
    // The same record gets the same id on every import, so a second import updates it instead of adding it again.
    expect(prepareImport([record]).proposals[0]!.id).toBe(first.proposals[0]!.id)
    expect(prepareImport([{ title: 'Lain', status: 'Sent' }]).proposals[0]!.id).not.toBe(first.proposals[0]!.id)
  })

  it('cuts or drops what the schema would refuse, and skips what is not a proposal', () => {
    const prepared = prepareImport([
      { id: 'x1', title: long(400), format: long(150), proposalText: long(12_000), platform: long(80), status: long(50), createdAt: long(50), sentDate: long(50), fields: ['bukan', 'objek'],
        score: { total: '64', redFlags: ['Anggaran rendah', 3], details: [{ name: 'Skill', score: 20, max: 30, reason: 5 }, { name: 'Rusak' }] } },
      { id: 'x2', title: 42, status: 7 },
      null, 42, 'teks', ['array'], {},
    ])
    expect(prepared.invalid).toBe(5)
    expect(parses(prepared.proposals).success).toBe(true)
    const [first, second] = prepared.proposals
    expect(first).toMatchObject({ id: 'x1', score: { total: 64, redFlags: ['Anggaran rendah'], details: [{ name: 'Skill', score: 20, max: 30, reason: '5' }] } })
    expect((first!.title as string).length).toBe(300)
    expect((first!.format as string).length).toBe(100)
    expect((first!.proposalText as string).length).toBe(10_000)
    expect((first!.platform as string).length).toBe(60)
    for (const key of ['status', 'createdAt', 'sentDate', 'fields']) expect(first, key).not.toHaveProperty(key)
    // A number becomes text; a status that is not a proposal status falls back to proposalStatus (absent here), as before.
    expect(second).toEqual({ id: 'x2', title: '42' })
  })

  it('leaves out records exported from this page that are still here (the API would add a copy)', () => {
    const items = [exportedRow('row-1'), exportedRow('row-9'), { id: 'old-1', title: 'Halaman lama' }]
    const workspace = workspaceJobs([exportedRow('row-1'), exportedRow('row-7', { externalId: 'old-7' }), null, 42])
    expect([...workspace.ids]).toEqual(['row-1', 'row-7'])
    expect([...workspace.imported.keys()]).toEqual(['old-7'])
    const prepared = prepareImport(items, workspace)
    expect(prepared.existing).toBe(1)
    expect(prepared.proposals.map((item) => item.id)).toEqual(['row-9', 'old-1'])
  })

  it('sends at most 1000 per request: batches of 500, in order', () => {
    const items = Array.from({ length: 1203 }, (_, at) => ({ id: `old-${at}`, title: `Proposal ${at}` }))
    expect(parses(items).success).toBe(false)
    const runs = batches(prepareImport(items).proposals)
    expect(IMPORT_BATCH).toBe(500)
    expect(runs.map((run) => run.length)).toEqual([500, 500, 203])
    expect(runs.flat().map((item) => item.id)).toEqual(items.map((item) => item.id))
    for (const run of runs) expect(parses(run).success).toBe(true)
  })

  it('says how many went in and what was left out and why', () => {
    expect(importSummary(3, { invalid: 0, existing: 0, generatedIds: 0 })).toBe('3 proposal diimpor atau diperbarui.')
    expect(importSummary(3, { invalid: 2, existing: 1, generatedIds: 4 })).toBe('3 proposal diimpor atau diperbarui. 1 dilewati karena sudah ada di Naya. 2 data dilewati karena bukan proposal yang valid. 4 proposal tanpa id diberi id otomatis.')
    expect(importSummary(1, { invalid: 0, existing: 1, kept: 2, generatedIds: 0 })).toBe('1 proposal diimpor atau diperbarui. 1 dilewati karena sudah ada di Naya. 2 dilewati agar analisis yang lebih lengkap di Naya tidak tertimpa.')
  })
})

/**
 * What POST /naya/jobs/import writes for one record, line for line from apps/api/src/modules/naya/jobs.ts, after
 * the record went through nayaJobImportSchema as the API parses it. Kept here so a change on either side shows.
 */
function apiWrites(record: unknown) {
  const item = nayaJobImportSchema.parse({ proposals: [record] }).proposals[0]!
  const raw = (item.fields ?? {}) as Record<string, unknown>
  return {
    score: typeof item.score?.total === 'number' ? Math.max(0, Math.min(100, Math.round(item.score.total))) : null,
    extra: typeof raw.extra === 'string' && raw.extra.trim() ? raw.extra.trim().slice(0, 5000) : null,
    result: {
      criteria: (item.score?.details ?? []).slice(0, 10).map((detail) => ({ name: detail.name.slice(0, 80), score: Math.round(detail.score), max: Math.round(detail.max) || 1, reason: (detail.reason ?? '').slice(0, 600) })),
      redFlags: (item.score?.redFlags ?? []).slice(0, 15).map((flag) => flag.slice(0, 300)),
      questions: [] as string[],
      imported: true,
    },
  }
}

describe('Impor JSON: the analysis of an export survives an import (Bug #1)', () => {
  const exportedRow = (id: string, over: Record<string, unknown> = {}) => ({
    id, externalId: null, platform: 'Upwork', jobUrl: null, status: 'done', error: null, title: 'Dashboard SaaS', score: null, decision: 'APPLY', winChance: 'tinggi', goal: 2,
    pageText: null, fields: { budget: '$30' }, extra: null, result: null, analysis: '## Ringkasan', proposalText: null, proposalStatus: 'Sent', proposalFormat: null,
    sentDate: '2026-12-09', tag: null, createdAt: '2026-12-10T03:00:00.000Z', startedAt: null, finishedAt: null, updatedAt: '2026-12-10T03:05:00.000Z', ...over,
  })
  const CRITERIA = [
    { name: 'Kecocokan skill', score: 28, max: 30, reason: 'Portofolio SaaS kuat.' },
    { name: 'Kualitas klien', score: 15, max: 20, reason: 'Pembayaran terverifikasi.' },
  ]
  /** A finished analysis as the finish handler stores it (criteria, red flags, questions, category, source note). */
  const ANALYSIS = { criteria: CRITERIA, redFlags: ['Anggaran di bawah pasar'], questions: ['Siapa pengguna utamanya?'], category: 'Tinggi', sourceNote: 'Dibaca dari teks halaman.' }

  it('moves result.criteria, result.redFlags and extra to where POST /import reads them', () => {
    const row = exportedRow('8f1e4b1c-0000-4000-8000-000000000002', { score: 82, extra: 'Klien minta mulai minggu ini.', result: ANALYSIS })
    // Before the fix: only the total went out, and the API rebuilt result from it with nothing in it.
    expect(apiWrites({ ...withoutNulls(row), score: { total: 82 } }).result).toMatchObject({ criteria: [], redFlags: [] })

    const [record] = prepareImport([row]).proposals
    expect(record).toEqual(expect.objectContaining({ score: { total: 82, details: CRITERIA, redFlags: ANALYSIS.redFlags }, fields: { budget: '$30', extra: 'Klien minta mulai minggu ini.' } }))
    // Moved, not copied: the API does not read these two where the export keeps them.
    expect(record).not.toHaveProperty('result')
    expect(record).not.toHaveProperty('extra')
    expect(nayaJobImportSchema.safeParse({ proposals: [record] }).success).toBe(true)

    const written = apiWrites(record)
    expect(written.score).toBe(82)
    expect(written.extra).toBe('Klien minta mulai minggu ini.')
    expect(written.result.criteria).toEqual(CRITERIA)
    expect(written.result.redFlags).toEqual(ANALYSIS.redFlags)
    // The limit of POST /import itself (no place for them in its payload): questions and the source note are not
    // brought back. A record already here that has them is not written over (next test).
    expect(written.result.questions).toEqual([])
  })

  it('keeps what a record already has in score, and restores criteria even without a total', () => {
    const own = { name: 'Dari berkas', score: 9, max: 10 }
    const [kept, unscored] = prepareImport([
      { id: 'old-1', title: 'Halaman lama', score: { total: 70, details: [own] }, result: ANALYSIS, fields: { extra: 'Isian sendiri' }, extra: 'Dari ekspor' },
      exportedRow('8f1e4b1c-0000-4000-8000-000000000003', { score: null, result: { criteria: [CRITERIA[0], { name: 'Rusak' }], redFlags: [], questions: [] } }),
    ]).proposals
    expect(kept).toMatchObject({ score: { total: 70, details: [own], redFlags: ANALYSIS.redFlags }, fields: { extra: 'Isian sendiri' } })
    expect(unscored!.score).toEqual({ details: [CRITERIA[0]] })
    expect(apiWrites(unscored)).toMatchObject({ score: null, result: { criteria: [CRITERIA[0]], redFlags: [] } })
    // Nothing to restore: the record goes out as before.
    expect(prepareImport([exportedRow('8f1e4b1c-0000-4000-8000-000000000004', { score: 64, result: { criteria: [], redFlags: [], questions: [] } })]).proposals[0]!.score).toEqual({ total: 64 })
  })

  it('leaves a record already here alone when the import would empty a fuller analysis', () => {
    const IMPORTED = { criteria: [CRITERIA[0]], redFlags: ['Anggaran di bawah pasar'], questions: [], imported: true }
    const workspace = workspaceJobs([
      // Analysed again after an import: it has questions and a source note now.
      exportedRow('row-7', { externalId: 'old-7', score: 74, result: ANALYSIS }),
      exportedRow('row-8', { externalId: 'old-8', score: 66, result: IMPORTED }),
      exportedRow('row-9', { externalId: 'old-9', score: 50, result: IMPORTED }),
    ])
    const prepared = prepareImport([
      { id: 'old-7', title: 'Halaman lama', status: 'Hired', score: 74 },
      // This page's own export of row-7 goes out under its externalId: the same record, with its questions.
      exportedRow('row-7', { externalId: 'old-7', score: 74, result: ANALYSIS }),
      exportedRow('row-8', { externalId: 'old-8', score: 66, result: IMPORTED }),
      { id: 'old-9', title: 'Tanpa skor' },
      { id: 'old-10', title: 'Baru' },
    ], workspace)
    expect(prepared.kept).toBe(3)
    // Imported and unchanged since: the same analysis goes back, nothing is lost.
    expect(prepared.proposals.map((item) => item.id)).toEqual(['old-8', 'old-10'])
    expect(apiWrites(prepared.proposals[0]).result).toEqual(IMPORTED)
    expect(nayaJobImportSchema.safeParse({ proposals: prepared.proposals }).success).toBe(true)
  })

  it('names what an import would empty', () => {
    const record = { id: 'old-1', score: { total: 70, details: [CRITERIA[0]], redFlags: ['x'] } }
    expect(importWouldEmpty({ score: 70, result: { criteria: [CRITERIA[0]], redFlags: ['x'], questions: [], imported: true } }, record)).toBe(false)
    expect(importWouldEmpty({ score: null, result: null }, { id: 'old-1' })).toBe(false)
    expect(importWouldEmpty({ score: 70, result: { criteria: [], redFlags: [], questions: ['Kapan mulai?'] } }, record)).toBe(true)
    expect(importWouldEmpty({ score: 70, result: { criteria: [], redFlags: [], questions: [], sourceNote: 'Dari teks halaman.' } }, record)).toBe(true)
    expect(importWouldEmpty({ score: 70, result: { criteria: [CRITERIA[0]], redFlags: [], questions: [] } }, { id: 'old-1', score: { total: 70 } })).toBe(true)
    expect(importWouldEmpty({ score: 70, result: { criteria: [], redFlags: ['x'], questions: [] } }, { id: 'old-1', score: { total: 70 } })).toBe(true)
    expect(importWouldEmpty({ score: 70, result: null }, { id: 'old-1' })).toBe(true)
  })
})
