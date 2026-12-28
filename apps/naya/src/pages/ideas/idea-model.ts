import type { NayaIdeaCriterion, NayaIdeaStatus } from '@repo/shared'
import type { BadgeTone } from '../../components/ny-ui/index.ts'

// Cek Laku: shapes from the API (/naya/ideas) and the words the page shows for them. The limits and score bands
// repeat @repo/shared's naya-ideas.ts (importing it would put zod in the bundle); ideas-page.test.tsx compares them.

export const IDEA_MIN = 10
export const IDEA_MAX = 4000
export const TARGET_MIN = 3
export const TARGET_MAX = 1000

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

export function verdictOf(score: number): { label: string; tone: BadgeTone } {
  if (score >= 70) return { label: 'Berpotensi laku', tone: 'success' }
  return score >= 45 ? { label: 'Perlu validasi', tone: 'warning' } : { label: 'Sulit laku', tone: 'danger' }
}
