import type { RosterAgent } from '@repo/shared/naya-roster'
import { agentLabel } from '../../format.ts'
import type { FilterChip } from '../board/board-model.ts'
import type { GatewayState, OfficeStation, RuntimeSnapshot } from '../../types.ts'

// Agent page (Fase 5A, NAYA_REDESIGN_RULES.md §5.2): the cards and the roster as pure data, with the
// page's own display names. Kantor's helpers (format.ts agentLabel, office-state.ts) are read, never changed.

export type AgentKind = 'hermes' | 'cli'
export const KIND_LABEL: Record<AgentKind, string> = { hermes: 'Profil Hermes', cli: 'Alat CLI' }

/** One agent card: a Hermes profile, or a coding tool on the machine (OpenCode, Claude Code). */
export interface AgentCard {
  id: string
  kind: AgentKind
  /** Where it comes from, e.g. "Profil Hermes" or "Alat CLI · Claude Code". */
  source: string
  model: string
  /** Hermes profiles only; the tools have no gateway. */
  gateway?: GatewayState
}

const TOOLS = [{ id: 'opencode', name: 'OpenCode', key: 'openCode' }, { id: 'claude-code', name: 'Claude Code', key: 'claudeCode' }] as const

/**
 * The card's title. format.ts calls both coding tools "Coder" (the office name), so on this page they
 * read "Coder · OpenCode" and "Coder · Claude Code"; every other agent keeps the office's name.
 */
export function agentTitle(id: string, station?: Pick<OfficeStation, 'name'>): string {
  const label = agentLabel(id, station ? { [id]: station.name } : undefined)
  const tool = TOOLS.find((item) => item.id === id)
  return tool && label === 'Coder' ? `Coder · ${tool.name}` : label
}

/**
 * The bridge's activity lines in English (mission-control.ts `activityLabel` and its ACTIVITY_LABELS), as this page
 * says them. Kantor shows the bridge's words as they are (Office.tsx, office-state.ts are not touched).
 */
const ACTIVITY_TEXT: Record<string, string> = {
  'On a break · gateway stopped': 'Sedang istirahat · gerbang berhenti',
  'On a break': 'Sedang istirahat',
  'Replying to a chat': 'Membalas chat',
  'Running a scheduled job': 'Menjalankan tugas terjadwal',
  'Using tools': 'Memakai alat',
  'Working on a request': 'Mengerjakan permintaan',
  'Building via OpenCode': 'Membangun lewat OpenCode',
}

/**
 * What an agent is doing, after its office state ("Mereview · <judul>"): "Kanban: <judul>" reads "Mengerjakan:
 * <judul>", and "Reviewing: <judul>" is the title alone, since the state before it already says "Mereview".
 * Lines the bridge writes in Indonesian ("Bekerja di …") stay as they are. Undefined when there is nothing.
 */
export function stationActivity(station: Pick<OfficeStation, 'state' | 'activity'>): string | undefined {
  const activity = station.activity?.trim()
  if (!activity) return undefined
  const [, prefix, title] = /^(Kanban|Reviewing):\s*([\s\S]*)$/.exec(activity) ?? []
  if (prefix === 'Kanban') return title ? `Mengerjakan: ${title}` : undefined
  if (prefix === 'Reviewing') return !title ? undefined : station.state === 'Reviewing' ? title : `Mereview: ${title}`
  return ACTIVITY_TEXT[activity] ?? activity
}

/** Every Hermes profile, then the coding tools that are installed. */
export function agentCards(runtime: RuntimeSnapshot): AgentCard[] {
  const profiles = runtime.profiles.availability === 'available' ? runtime.profiles.data : []
  return [
    ...profiles.map((profile): AgentCard => ({ id: profile.name, kind: 'hermes', source: KIND_LABEL.hermes, model: profile.model, gateway: profile.gateway })),
    ...TOOLS.flatMap((tool): AgentCard[] => {
      const source = runtime[tool.key]
      return source?.availability === 'available' ? [{ id: tool.id, kind: 'cli', source: `${KIND_LABEL.cli} · ${tool.name}`, model: source.data }] : []
    }),
  ]
}

/** The coding tools the server reported as not readable (a tool the API does not report at all is left out). */
export function missingTools(runtime: RuntimeSnapshot): string[] {
  return TOOLS.filter((tool) => runtime[tool.key]?.availability === 'unavailable').map((tool) => tool.name)
}

export type RosterStatus = 'active' | 'inactive'
export const ROSTER_STATUS_LABEL: Record<RosterStatus, string> = { active: 'Aktif', inactive: 'Belum tersedia' }

export interface AgentFilters { query: string; kinds: AgentKind[]; statuses: RosterStatus[]; pillars: string[] }
export const EMPTY_FILTERS: AgentFilters = { query: '', kinds: [], statuses: [], pillars: [] }

const matches = (query: string, ...fields: (string | undefined)[]) => {
  const needle = query.trim().toLowerCase()
  return !needle || fields.some((field) => field?.toLowerCase().includes(needle))
}

/** The cards that pass the search (title, id, model, source) and the "Jenis agent" filter. */
export function filterCards(cards: AgentCard[], filters: AgentFilters, title: (card: AgentCard) => string): AgentCard[] {
  return cards.filter((card) => (!filters.kinds.length || filters.kinds.includes(card.kind)) && matches(filters.query, title(card), card.id, card.model, card.source))
}

/** The roster rows that pass the search (every text field) and the status and pillar filters. */
export function filterRoster(roster: readonly RosterAgent[], filters: AgentFilters): RosterAgent[] {
  return roster.filter((agent) => (!filters.statuses.length || filters.statuses.includes(agent.available ? 'active' : 'inactive'))
    && (!filters.pillars.length || filters.pillars.includes(agent.pillar))
    && matches(filters.query, agent.label, agent.name, agent.pillar, agent.input, agent.output, agent.pic, agent.code))
}

/** The roster's pillars in the order they first appear. */
export function rosterPillars(roster: readonly RosterAgent[]): string[] {
  return [...new Set(roster.map((agent) => agent.pillar))]
}

export const filterCount = (filters: AgentFilters) => filters.kinds.length + filters.statuses.length + filters.pillars.length

/** One removable chip per active value, as on Papan Tugas. */
export function agentChips(filters: AgentFilters): FilterChip<AgentFilters>[] {
  const query = filters.query.trim()
  return [
    ...(query ? [{ id: 'query', label: `Kata kunci "${query}"`, next: { ...filters, query: '' } }] : []),
    ...filters.kinds.map((value) => ({ id: `kind:${value}`, label: `Jenis ${KIND_LABEL[value]}`, next: { ...filters, kinds: filters.kinds.filter((item) => item !== value) } })),
    ...filters.statuses.map((value) => ({ id: `status:${value}`, label: `Roster ${ROSTER_STATUS_LABEL[value]}`, next: { ...filters, statuses: filters.statuses.filter((item) => item !== value) } })),
    ...filters.pillars.map((value) => ({ id: `pillar:${value}`, label: value, next: { ...filters, pillars: filters.pillars.filter((item) => item !== value) } })),
  ]
}

export const toggle = <T>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])

/** Gateway badge tone: running is good, stopped needs a look, unknown is a warning. */
export function gatewayTone(state: GatewayState): 'success' | 'danger' | 'warning' {
  return state === 'Running' ? 'success' : state === 'Stopped' ? 'danger' : 'warning'
}
