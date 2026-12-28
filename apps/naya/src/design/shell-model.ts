// Pure helpers for the app shell (header, menu drawer). Kept apart from shell.tsx so they can be
// unit-tested and so the component file only exports components.

import { Bot, BriefcaseBusiness, Clapperboard, House, Lightbulb, ListTodo, Palette, Radar, Settings, SquareKanban, type LucideIcon } from 'lucide-react'
import { formatTime } from '../format.ts'
import type { RequestState } from '../request-state.ts'
import type { Page } from '../routes.ts'

/** Menu icons (lucide-react, rendered at 16px with the shared stroke; §3.7). */
export const NAV_ICON: Record<Page, LucideIcon> = {
  Office: House,
  'My Tasks': ListTodo,
  'Task Board': SquareKanban,
  Agents: Bot,
  Content: Clapperboard,
  Jobs: BriefcaseBusiness,
  Radar,
  Ideas: Lightbulb,
  Brands: Palette,
  Settings,
}

/** "Raka Pratama" -> "RP"; one word -> its first letter. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0]?.[0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase() || '?'
}

export type SyncState = 'pending' | 'ok' | 'stale' | 'failed'
export interface SyncStatus { state: SyncState; label: string }

/**
 * The header's connection line, from the dashboard poll. A failed refresh after a good load keeps the
 * data (marked stale by mergeRefresh), so "failed" only means it never loaded.
 */
export function syncStatus(dashboard: RequestState<{ fetchedAt: string }>, time: (iso: string) => string = formatTime): SyncStatus {
  if (dashboard.status === 'ready') {
    const at = time(dashboard.data.fetchedAt)
    return dashboard.stale ? { state: 'stale', label: `Sinkron ${at} · data lama` } : { state: 'ok', label: `Sinkron ${at}` }
  }
  if (dashboard.status === 'failed') return { state: 'failed', label: 'API tidak tersedia' }
  return { state: 'pending', label: 'Menghubungkan…' }
}
