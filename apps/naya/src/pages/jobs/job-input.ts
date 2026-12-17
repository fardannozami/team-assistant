import { FIELD_GROUPS, FIELD_LABEL } from './job-labels.ts'
import { PROPOSAL_STATUSES, type Job, type JobFields } from './job-model.ts'

// Job Analyzer input, checked before it goes out: what the API's zod schemas (packages/shared/src/naya-jobs.ts)
// would refuse with a 400 is fixed or caught here first. Pure functions, no zod (the bundle stays free of it,
// R-F6 #7): job-input.test.ts holds these rules to the schemas themselves.

/* ---------- Fields (nayaJobFieldsSchema) ---------- */

/** Per text field, the most characters the API takes (after trimming). The two choice fields have none. */
export const JOB_FIELD_MAX = Object.fromEntries(FIELD_GROUPS.flatMap((group) => group.fields).flatMap((field) => (field.max ? [[field.key, field.max]] : []))) as Partial<Record<keyof JobFields, number>>

/** Every field cut to its maximum; `cut` names the ones that were longer. */
export function clampFields(fields: JobFields): { fields: JobFields; cut: (keyof JobFields)[] } {
  const next: Record<string, string | undefined> = { ...fields }
  const cut: (keyof JobFields)[] = []
  for (const [key, value] of Object.entries(fields) as [keyof JobFields, string | undefined][]) {
    const max = JOB_FIELD_MAX[key]
    if (!max || typeof value !== 'string' || value.trim().length <= max) continue
    next[key] = value.trim().slice(0, max).trimEnd()
    cut.push(key)
  }
  return { fields: next as JobFields, cut }
}

/** The short note after a cut: which fields, and to how many characters. */
export function cutNotice(cut: (keyof JobFields)[]): string | undefined {
  if (!cut.length) return undefined
  return `Dipotong ke batas maksimal: ${cut.map((key) => `${FIELD_LABEL[key]} (${(JOB_FIELD_MAX[key] ?? 0).toLocaleString('id-ID')} karakter)`).join(', ')}.`
}

/* ---------- Link (nayaJobSchema.jobUrl) ---------- */

export const JOB_URL_MAX = 2000

/** "www.upwork.com/jobs/…" becomes "https://www.upwork.com/jobs/…"; an empty box stays empty. */
export function normalizeJobUrl(value: string): string {
  const url = value.trim()
  if (!url || /^https?:\/\//i.test(url)) return url
  if (url.startsWith('//')) return `https:${url}`
  // Another scheme (ftp://…) is left as typed, so jobUrlError can say what is wrong with it.
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(url)) return url
  return `https://${url}`
}

/** Why the API would refuse this (normalized) link, in Indonesian; undefined when it is fine or empty. */
export function jobUrlError(url: string): string | undefined {
  if (!url) return undefined
  if (url.length > JOB_URL_MAX) return 'Tautan terlalu panjang (maks. 2.000 karakter).'
  if (/\s/.test(url)) return 'Tautan tidak boleh berisi spasi.'
  if (!/^https?:\/\//i.test(url)) return 'Tautan harus diawali http:// atau https://.'
  try {
    const { hostname } = new URL(url)
    if (hostname.startsWith('.') || !/\.[^.]/.test(hostname)) throw new Error('no domain')
  } catch {
    return 'Tautan tidak valid. Contoh: https://www.upwork.com/jobs/~01…'
  }
  return undefined
}

/* ---------- Tracking (nayaJobUpdateSchema.sentDate) ---------- */

/**
 * The date goes out only when it was changed: an untouched date is left to the API (which fills in today when a
 * status other than Draft has none), and `null` only clears a date the person emptied themselves.
 */
export const sentDatePatch = (form: string, saved: string): { sentDate?: string | null } => (form === saved ? {} : { sentDate: form || null })

/* ---------- Analisis ulang (jobs.ts retry) ---------- */

/** The API answers 409 for an imported record with nothing to read again: no link, no page text, no field. */
export const canReanalyze = (job: Pick<Job, 'externalId' | 'result' | 'pageText' | 'jobUrl' | 'fields'>) =>
  !((job.externalId || job.result?.imported) && !job.pageText && !job.jobUrl && Object.keys(job.fields ?? {}).length === 0)

export const REANALYZE_BLOCKED = 'Data impor ini tidak punya isi lowongan (tautan, teks halaman, atau isian) untuk dianalisis ulang.'

/* ---------- Impor JSON (nayaJobImportSchema) ---------- */

/** The API takes at most 1000 per request; smaller batches keep each request light. */
export const IMPORT_BATCH = 500
const ID_MAX = 100
/** Cut to fit (the API cuts these itself once they pass). */
const TEXT_MAX = { title: 300, format: 100, proposalText: 10_000, platform: 60 } as const
/** Dropped when longer (a cut date or status would be wrong, not shorter). */
const SHORT_MAX = { createdAt: 40, sentDate: 40, status: 40 } as const

type Plain = Record<string, unknown>
const isPlain = (value: unknown): value is Plain => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const toText = (value: unknown) => (typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'boolean' ? String(value) : undefined)

/** Every `null` (and `undefined`) out, at any depth: the import schema has `.optional()`, not `.nullable()`. */
export function withoutNulls<T>(value: T): T {
  if (Array.isArray(value)) return value.filter((item) => item != null).map(withoutNulls) as T
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).filter(([, item]) => item != null).map(([key, item]) => [key, withoutNulls(item)])) as T
  return value
}

/** The score object the schema takes: a numeric total, string red flags, complete criteria; anything else left out. */
function cleanScore(value: unknown): Plain | undefined {
  if (!isPlain(value)) return undefined
  const score: Plain = { ...value }
  const total = typeof score.total === 'number' ? score.total : typeof score.total === 'string' && score.total.trim() ? Number(score.total) : Number.NaN
  if (Number.isFinite(total)) score.total = total
  else delete score.total
  if (Array.isArray(score.redFlags)) score.redFlags = score.redFlags.filter((flag) => typeof flag === 'string')
  else delete score.redFlags
  if (Array.isArray(score.details)) {
    score.details = score.details
      .filter((detail): detail is Plain => isPlain(detail) && typeof detail.name === 'string' && Number.isFinite(detail.score) && Number.isFinite(detail.max))
      .map((detail) => (detail.reason === undefined || typeof detail.reason === 'string' ? detail : { ...detail, reason: toText(detail.reason) ?? '' }))
  } else delete score.details
  return score
}

/** FNV-1a, twice with different seeds: a short id that is the same for the same record on every import. */
function stableHash(text: string): string {
  const fnv = (seed: number) => {
    let hash = seed
    for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
    return (hash >>> 0).toString(16).padStart(8, '0')
  }
  return fnv(0x811c9dc5) + fnv(0x2f2a6b1d)
}

/** A record this page exported itself: it carries `externalId: null` and its own row id (the API would add it again). */
const exportedHere = (item: unknown): item is Plain & { id: string } => isPlain(item) && 'externalId' in item && item.externalId == null && typeof item.id === 'string'

/** Whether the file has records exported from this page, whose ids must be checked against the workspace first. */
export const needsExistingIds = (items: unknown[]) => items.some(exportedHere)

export interface PreparedImport {
  /** What goes to POST /api/jobs/import, in batches of IMPORT_BATCH. */
  proposals: Plain[]
  /** Not an object (null, a number, an array…): not a proposal. */
  invalid: number
  /** Exported from this page and still here: sending it again would make a copy, so it is left out. */
  existing: number
  /** Had no usable id (missing, empty or over 100 characters) and got a stable one from its content. */
  generatedIds: number
}

/**
 * The records of a JSON file (the old standalone page's export, or this page's) shaped for the import schema:
 * the old field names mapped as before, nulls dropped, texts cut to their limits, and an id for every record.
 */
export function prepareImport(items: unknown[], existingIds: ReadonlySet<string> = new Set()): PreparedImport {
  const prepared: PreparedImport = { proposals: [], invalid: 0, existing: 0, generatedIds: 0 }
  for (const item of items) {
    if (!isPlain(item)) { prepared.invalid++; continue }
    if (exportedHere(item) && existingIds.has(item.id)) { prepared.existing++; continue }
    const status = item.status && (PROPOSAL_STATUSES as readonly unknown[]).includes(item.status) ? item.status : item.proposalStatus
    const record: Plain = withoutNulls({ ...item, format: item.format ?? item.proposalFormat, status, score: typeof item.score === 'number' ? { total: item.score } : item.score })
    for (const [key, max] of Object.entries(TEXT_MAX)) {
      const value = toText(record[key])
      if (value === undefined) delete record[key]
      else record[key] = value.slice(0, max)
    }
    for (const [key, max] of Object.entries(SHORT_MAX)) {
      const value = toText(record[key])
      if (value === undefined || value.length > max) delete record[key]
      else record[key] = value
    }
    if (!isPlain(record.fields)) delete record.fields
    const score = cleanScore(record.score)
    if (score) record.score = score
    else delete record.score
    if (Object.keys(record).length === 0) { prepared.invalid++; continue }
    const id = (toText(item.externalId) ?? toText(item.id) ?? '').trim()
    if (id && id.length <= ID_MAX) record.id = id
    else {
      const content = Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'id' && key !== 'externalId'))
      record.id = `import-${stableHash(id || JSON.stringify(content))}`
      prepared.generatedIds++
    }
    prepared.proposals.push(record)
  }
  return prepared
}

/** `items` in runs of `size`, in order. */
export function batches<T>(items: T[], size = IMPORT_BATCH): T[][] {
  const runs: T[][] = []
  for (let at = 0; at < items.length; at += size) runs.push(items.slice(at, at + size))
  return runs
}

/** The line after an import: how many went in, and what was left out and why. */
export function importSummary(saved: number, prepared: Pick<PreparedImport, 'invalid' | 'existing' | 'generatedIds'>): string {
  return [
    `${saved} proposal diimpor atau diperbarui.`,
    prepared.existing ? `${prepared.existing} dilewati karena sudah ada di Naya.` : '',
    prepared.invalid ? `${prepared.invalid} data dilewati karena bukan proposal yang valid.` : '',
    prepared.generatedIds ? `${prepared.generatedIds} proposal tanpa id diberi id otomatis.` : '',
  ].filter(Boolean).join(' ')
}
