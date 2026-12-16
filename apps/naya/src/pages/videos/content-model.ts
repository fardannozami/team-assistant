import type { FilterChip } from '../board/board-model.ts'
import { KIND_META, PLATFORM_COPY, STATUS_META } from './content-labels.ts'
import { postOf, type ContentKind, type Platform, type Video, type VideoSettings } from './video-model.ts'

// Konten (Fase 5B, NAYA_REDESIGN_RULES.md §5.3 + R-F5): the list's search and filters as pure data, plus
// the connection state each settings panel shows in its accordion header. Filter state lives in the page
// only (§1.1: no localStorage, no ?query in the hash).

type VideoStatus = Video['status']

export interface ContentFilters { query: string; kinds: ContentKind[]; statuses: VideoStatus[]; platforms: Platform[] }
export const EMPTY_FILTERS: ContentFilters = { query: '', kinds: [], statuses: [], platforms: [] }

/** Search reads the topic, the title and the caption (case-insensitive). */
export function matchesQuery(video: Video, query: string): boolean {
  const needle = query.trim().toLowerCase()
  return !needle || [video.topic, video.title, video.caption].some((field) => field?.toLowerCase().includes(needle))
}

/** A platform filter keeps content that went to it, is going, or failed to (a post status exists there). */
export const onPlatform = (video: Video, platform: Platform) => postOf(video, platform).status !== null

/** AND across dimensions, OR within one (as on Papan Tugas). */
export function filterVideos(videos: Video[], filters: ContentFilters): Video[] {
  return videos.filter((video) => (!filters.kinds.length || filters.kinds.includes(video.kind))
    && (!filters.statuses.length || filters.statuses.includes(video.status))
    && (!filters.platforms.length || filters.platforms.some((platform) => onPlatform(video, platform)))
    && matchesQuery(video, filters.query))
}

export const filterCount = (filters: ContentFilters) => filters.kinds.length + filters.statuses.length + filters.platforms.length
export const isFiltering = (filters: ContentFilters) => filterCount(filters) > 0 || filters.query.trim() !== ''

/** One removable chip per active value, plus the search words. */
export function contentChips(filters: ContentFilters): FilterChip<ContentFilters>[] {
  const query = filters.query.trim()
  return [
    ...(query ? [{ id: 'query', label: `Kata kunci "${query}"`, next: { ...filters, query: '' } }] : []),
    ...filters.kinds.map((value) => ({ id: `kind:${value}`, label: `Jenis ${KIND_META[value].label}`, next: { ...filters, kinds: filters.kinds.filter((item) => item !== value) } })),
    ...filters.statuses.map((value) => ({ id: `status:${value}`, label: `Status ${STATUS_META[value].label}`, next: { ...filters, statuses: filters.statuses.filter((item) => item !== value) } })),
    ...filters.platforms.map((value) => ({ id: `platform:${value}`, label: `Platform ${PLATFORM_COPY[value].name}`, next: { ...filters, platforms: filters.platforms.filter((item) => item !== value) } })),
  ]
}

export const toggle = <T>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])

/** Per platform, whether a content card may offer its post/send button (same rule as before the redesign). */
export function postable(settings: VideoSettings | undefined): Record<Platform, boolean> {
  return {
    instagram: Boolean(settings?.instagram.connected && settings.instagram.available),
    facebook: Boolean(settings?.facebook.connected),
    wordpress: Boolean(settings?.wordpress.connected),
  }
}

export type Connection = { label: string; tone: 'success' | 'warning' | 'neutral' }

/** The badge in a settings accordion header: connected (with the account), connected but limited, or not yet. */
export function connectionOf(settings: VideoSettings, platform: Platform): Connection {
  const state = settings[platform]
  if (!state.connected) return { label: 'Belum terhubung', tone: 'neutral' }
  if (!state.available) return { label: 'Terhubung · terbatas', tone: 'warning' }
  return { label: 'Terhubung', tone: 'success' }
}
