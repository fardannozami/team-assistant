// Job Radar (#/radar): the shapes GET /api/radar answers (apps/api/src/modules/naya/radar.ts) and the pure
// helpers of the page (labels, the list address, the monogram, the cooldown text). Kept apart from the
// components so they can be unit-tested.

import { avatarTone, type AvatarTone } from '../../components/ny-ui/avatar-tone.ts'
import type { BadgeTone } from '../../components/ny-ui/badge.tsx'

export type RadarCategory = 'uiux' | 'developer'
export type CategoryFilter = 'all' | RadarCategory
export type MarkFilter = 'all' | 'saved' | 'applied'

export interface RadarJob {
  id: string
  source: string
  sourceLabel: string
  category: RadarCategory
  title: string
  company: string
  location: string | null
  salary: string | null
  jobType: string | null
  tags: string[]
  url: string
  /** Plain text the API cut from the source's HTML; rendered as text, never as markup. */
  summary: string | null
  postedAt: string | null
  fetchedAt: string
  /** False once the source stopped listing it; such openings only show under their marks. */
  isActive: boolean
  saved: boolean
  applied: boolean
  note: string | null
  markedByName: string | null
  markedAt: string | null
}

export interface RadarSourceInfo { id: string; label: string; homepage: string; count: number; lastSuccessAt: string | null; error: string | null }

export interface RadarList {
  jobs: RadarJob[]
  total: number
  offset: number
  limit: number
  nextOffset: number | null
  counts: { category: Record<CategoryFilter, number>; mark: Record<MarkFilter, number> }
  sources: RadarSourceInfo[]
  lastSyncedAt: string | null
  refreshAvailableAt: string | null
  fetchedAt: string
}

/** What PUT /api/radar/:id/mark answers. */
export type MarkState = Pick<RadarJob, 'id' | 'saved' | 'applied' | 'note' | 'markedByName' | 'markedAt'>

export interface RadarFilters { category: CategoryFilter; mark: MarkFilter; source: string; query: string }
export const EMPTY_FILTERS: RadarFilters = { category: 'all', mark: 'all', source: 'all', query: '' }

/** Per page of the list ("Muat lebih banyak" adds the next). */
export const PAGE_SIZE = 30
/** Mirrors NAYA_RADAR_NOTE_MAX in @repo/shared (the API refuses longer notes). */
export const NOTE_MAX = 1000

export const CATEGORY_OPTIONS: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'uiux', label: 'UI/UX' },
  { value: 'developer', label: 'Developer' },
]
/** The three views of the page (Radix tabs); "Semua lowongan" so it never reads as the category's "Semua". */
export const MARK_OPTIONS: { value: MarkFilter; label: string }[] = [
  { value: 'all', label: 'Semua lowongan' },
  { value: 'saved', label: 'Ditandai' },
  { value: 'applied', label: 'Dilamar' },
]

export const CATEGORY_META: Record<RadarCategory, { label: string; tone: BadgeTone }> = {
  uiux: { label: 'UI/UX', tone: 'info' },
  developer: { label: 'Developer', tone: 'success' },
}

const JOB_TYPE_LABEL: Record<string, string> = {
  'full-time': 'Penuh waktu',
  'part-time': 'Paruh waktu',
  contract: 'Kontrak',
  internship: 'Magang',
  freelance: 'Lepas',
  temporary: 'Sementara',
}
export const jobTypeLabel = (value: string | null) => (value ? JOB_TYPE_LABEL[value] ?? null : null)

/** The list address for the filters and how many rows to fetch from where. */
export function radarPath(filters: RadarFilters, offset = 0, limit = PAGE_SIZE): string {
  const params = new URLSearchParams()
  if (filters.category !== 'all') params.set('category', filters.category)
  if (filters.mark !== 'all') params.set('mark', filters.mark)
  if (filters.source !== 'all') params.set('source', filters.source)
  const query = filters.query.trim()
  if (query) params.set('q', query)
  params.set('limit', String(limit))
  if (offset) params.set('offset', String(offset))
  return `/api/radar?${params.toString()}`
}

export const isFiltering = (filters: RadarFilters) => filters.category !== 'all' || filters.mark !== 'all' || filters.source !== 'all' || filters.query.trim() !== ''

/** "GitLab" -> "GI", "Kopi Digital" -> "KD": the company's monogram (no external logo is ever loaded). */
export function monogram(company: string): string {
  const words = company.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  const letters = words.length > 1 ? `${words[0]![0]}${words[1]![0]}` : words[0]!.slice(0, 2)
  return letters.toUpperCase()
}
export const monogramTone = (company: string): AvatarTone => avatarTone(company)

/** "Remote · Indonesia"; just "Remote" when the source says nothing more (or only says remote). */
export function locationText(location: string | null): string {
  const text = (location ?? '').trim()
  if (!text || /^(remote|anywhere|worldwide)$/i.test(text)) return 'Remote'
  return /\bremote\b/i.test(text) ? text : `Remote · ${text}`
}

/**
 * Who marked an opening last, for the row and the detail: "Dilamar" wins over "Ditandai"; a note alone reads
 * "Catatan". Null while nobody marked it (or the API sent no name).
 */
export function markedBy(job: Pick<RadarJob, 'saved' | 'applied' | 'note' | 'markedByName'>): { kind: 'applied' | 'saved' | 'note'; label: string; name: string } | null {
  if (!job.markedByName || !(job.saved || job.applied || job.note)) return null
  if (job.applied) return { kind: 'applied', label: 'Dilamar', name: job.markedByName }
  if (job.saved) return { kind: 'saved', label: 'Ditandai', name: job.markedByName }
  return { kind: 'note', label: 'Catatan', name: job.markedByName }
}

/** Whole minutes (rounded up) until a refresh may run again; null when it may now. */
export function cooldownMinutes(availableAt: string | null, now = Date.now()): number | null {
  if (!availableAt) return null
  const ms = Date.parse(availableAt) - now
  if (!Number.isFinite(ms) || ms <= 0) return null
  return Math.max(1, Math.ceil(ms / 60_000))
}

/** The empty-state text for what is being looked at. */
export function emptyText(filters: RadarFilters, hasAny: boolean): { title: string; body: string } {
  const query = filters.query.trim()
  if (query || filters.source !== 'all' || (filters.category !== 'all' && filters.mark === 'all' && hasAny)) {
    return { title: 'Tidak ada lowongan yang cocok', body: query ? `Tidak ada lowongan untuk "${query}" dengan filter ini. Ubah kata kunci atau reset filter.` : 'Tidak ada lowongan dengan filter ini. Coba kategori atau sumber lain.' }
  }
  if (filters.mark === 'saved') return { title: 'Belum ada lowongan yang ditandai', body: 'Tekan Tandai pada lowongan yang menarik, supaya seluruh tim bisa melihatnya di sini.' }
  if (filters.mark === 'applied') return { title: 'Belum ada lowongan yang dilamar', body: 'Setelah melamar lewat Buka Lowongan, tekan Dilamar agar anggota tim lain tidak melamar dua kali.' }
  return { title: 'Radar belum punya lowongan', body: 'Sinkronisasi berjalan otomatis setiap dua jam. Tekan Segarkan untuk mengambil lowongan sekarang.' }
}

/** Replaces one opening's marks in a list (after PUT .../mark), keeping the rest as they are. */
export function withMark(jobs: RadarJob[], state: MarkState): RadarJob[] {
  return jobs.map((job) => (job.id === state.id ? { ...job, ...state } : job))
}

/** What the screen reader hears after a mark changed. */
export function markAnnouncement(job: Pick<RadarJob, 'title'>, field: 'saved' | 'applied' | 'note', state: MarkState): string {
  if (field === 'note') return state.note ? `Catatan untuk ${job.title} disimpan.` : `Catatan untuk ${job.title} dihapus.`
  if (field === 'saved') return state.saved ? `${job.title} ditandai untuk tim.` : `Tanda ${job.title} dilepas.`
  return state.applied ? `${job.title} dicatat sudah dilamar.` : `Status dilamar ${job.title} dibatalkan.`
}
