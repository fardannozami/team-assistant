import type { NayaIdeaCriterion, NayaIdeaStatus } from '@repo/shared'
import type { BadgeTone } from '../../components/ny-ui/index.ts'

// Cek Laku: shapes from the API (/naya/ideas) and the words the page shows for them. The limits and score bands
// repeat @repo/shared's naya-ideas.ts (importing it would put zod in the bundle); ideas-page.test.tsx compares them.

export const IDEA_MIN = 10
export const IDEA_MAX = 4000
export const TARGET_MIN = 3
export const TARGET_MAX = 1000

export interface IdeaDraft { idea: string; target: string }
export const EMPTY_DRAFT: IdeaDraft = { idea: '', target: '' }
export const IDEA_FORM_LEAD = 'Dewan marketing simulasi menilai apakah ide ini bakal laku di target market Anda, dan apa yang perlu diuji dulu.'

/** A row of the list; `idea` and `target` are cut short there. */
export interface IdeaSummary {
  id: string
  idea: string
  target: string
  status: NayaIdeaStatus
  error: string | null
  score: number | null
  createdAt: string
  createdBy: string | null
}
export interface IdeaCheck extends IdeaSummary {
  summary: string | null
  /** Empty for a check from before the score was split. */
  criteria: NayaIdeaCriterion[]
  advisors: string[]
  report: string | null
  startedAt: string | null
  finishedAt: string | null
}

export const isPending = (check: Pick<IdeaSummary, 'status'>) => check.status === 'queued' || check.status === 'running'

export const IDEA_STATUS_META: Record<NayaIdeaStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: 'Antrean', tone: 'neutral' },
  running: { label: 'Disidangkan', tone: 'info' },
  done: { label: 'Selesai', tone: 'success' },
  failed: { label: 'Gagal', tone: 'danger' },
}

export function verdictOf(score: number): { key: 'laku' | 'validasi' | 'sulit'; label: string; tone: BadgeTone } {
  if (score >= 70) return { key: 'laku', label: 'Berpotensi laku', tone: 'success' }
  return score >= 45 ? { key: 'validasi', label: 'Perlu validasi', tone: 'warning' } : { key: 'sulit', label: 'Sulit laku', tone: 'danger' }
}

/* ---------- The category filter over the list ---------- */

export type IdeaCategory = 'laku' | 'validasi' | 'sulit' | 'proses' | 'gagal'
/** `optional` ones are offered only while there is something in them. */
export const IDEA_CATEGORIES: { key: IdeaCategory; label: string; tone: BadgeTone; optional?: boolean }[] = [
  { key: 'laku', label: 'Berpotensi laku', tone: 'success' },
  { key: 'validasi', label: 'Perlu validasi', tone: 'warning' },
  { key: 'sulit', label: 'Sulit laku', tone: 'danger' },
  { key: 'proses', label: 'Diproses', tone: 'info', optional: true },
  { key: 'gagal', label: 'Gagal', tone: 'neutral', optional: true },
]

/** Every check is in exactly one category. */
export function categoryOf(check: Pick<IdeaSummary, 'status' | 'score'>): IdeaCategory {
  if (isPending(check)) return 'proses'
  return check.status === 'done' && check.score !== null ? verdictOf(check.score).key : 'gagal'
}

/** The checks whose idea or target holds every word typed. */
export function searchIdeas(checks: IdeaSummary[], query: string): IdeaSummary[] {
  const words = query.toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean)
  return checks.filter((check) => { const text = `${check.idea} ${check.target}`.toLocaleLowerCase('id-ID'); return words.every((word) => text.includes(word)) })
}
