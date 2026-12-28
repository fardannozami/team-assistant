// Pengaturan (Fase 6B, NAYA_REDESIGN_RULES.md §5.6 + R-F6 #14–18): labels and pure helpers, so the page stays
// markup only and the copy is tested in one place. Gating stays on me.can.* (§0 #4); the role string is display only.

import type { BadgeTone } from '../../components/ny-ui/index.ts'
import type { Me, NayaAgent, Permissions, SessionUser } from '../../access.ts'
import type { Theme } from '../../preferences.ts'

export const PAGE = 'Pengaturan'
export const NO_ROLE = 'Tanpa peran'
export const ACCOUNT_NOTE = 'Naya memakai akun daily; peran diatur di daily (Pengaturan › Pengguna).'
export const THEME_NOTE = 'Tersimpan di browser ini dan berlaku di semua halaman, termasuk Kantor.'
export const AGENTS_EMPTY = 'Belum ada agent yang didaftarkan.'
export const HERMES_OFF = 'Hermes belum terhubung'
export const MANAGE_NOTE = 'Agent, kunci API Hermes, dan token MCP diatur di daily.'
export const MANAGE_LINK = 'Atur di daily › Pengaturan › AI'
export const CHAT_NONE = 'Tidak tersedia'

export const THEME_OPTIONS: readonly { value: Theme; label: string }[] = [
  { value: 'light', label: 'Terang' },
  { value: 'dark', label: 'Gelap' },
]

type ActionKey = Exclude<keyof Permissions, 'chat' | 'see'>

/** "Aksi": what this person may do (R-F6 #15: manageAgents is listed too). */
export const ACTIONS: readonly (readonly [ActionKey, string])[] = [
  ['instruct', 'Memberi instruksi baru ke tim AI'],
  ['review', 'Menyetujui, meminta revisi, atau menolak hasil kerja'],
  ['comment', 'Berkomentar di tugas'],
  ['manageAgents', 'Mengelola agent AI di daily'],
]

/** "Akses Halaman". Kalender and Pemakaian are overlays inside Kantor, not pages (G-19). */
export const VIEWS: readonly (readonly [keyof Permissions['see'], string])[] = [
  ['allTasks', 'Melihat semua kartu di Papan Tugas (tanpa ini: hanya kartu yang ditugaskan kepada Anda)'],
  ['agents', 'Membuka halaman Agent'],
  ['calendar', 'Melihat Kalender di Kantor'],
  ['usage', 'Melihat Pemakaian di Kantor'],
  ['videos', 'Membuat konten (blog, post sosmed, Reels) dengan Claude Code'],
  ['jobs', 'Memakai Job Analyzer'],
  ['ideas', 'Memakai Cek Laku'],
  ['brands', 'Membuka Panduan Brand (Owner, Admin, dan PM bisa mengubahnya)'],
]

export interface Capability { key: string; label: string; allowed: boolean }

export function capabilities(can: Permissions): { actions: Capability[]; views: Capability[] } {
  return {
    actions: ACTIONS.map(([key, label]) => ({ key, label, allowed: Boolean(can[key]) })),
    views: VIEWS.map(([key, label]) => ({ key, label, allowed: Boolean(can.see[key]) })),
  }
}

/** Screen-reader prefix of a capability row; the Check / Minus icon is decoration (non-colour cue: icon + text). */
export const allowedText = (allowed: boolean) => (allowed ? 'Diizinkan' : 'Tidak diizinkan')

const ROLE_TONE: Record<string, BadgeTone> = { Owner: 'success', Admin: 'info', PM: 'warning', Employee: 'neutral' }

/** The role badge: its own tone per daily role, neutral for an unknown role, and `Tanpa peran` when there is none. */
export function roleBadge(role: string | null | undefined): { label: string; tone: BadgeTone } {
  const name = role?.trim()
  if (!name) return { label: NO_ROLE, tone: 'neutral' }
  return { label: name, tone: ROLE_TONE[name] ?? 'neutral' }
}

const LEAD_LABEL: Record<NonNullable<SessionUser['lead']>, string> = { design: 'Lead desain', development: 'Lead pengembangan' }

export const leadLabel = (lead: SessionUser['lead']) => (lead ? LEAD_LABEL[lead] : null)

/** Shown only when the account is linked to a team member record (then cards and items can name them PIC). */
export const PIC_LINKED = 'Bisa menjadi PIC'

/** The agents this person may chat with: me.can.chat holds profile ids; show the display name (the id when unknown). */
export function chatAgents(me: Pick<Me, 'can' | 'agents'>): { profile: string; name: string }[] {
  const names = new Map(me.agents.map((agent) => [agent.profile, agent.displayName.trim()]))
  return me.can.chat.map((profile) => ({ profile, name: names.get(profile) || profile }))
}

/** Badges of one registered agent besides its name: lead of the AI team, and a warning while its key is missing. */
export function agentBadges(agent: Pick<NayaAgent, 'isLead' | 'hasKey'>): { label: string; tone: BadgeTone }[] {
  return [
    ...(agent.isLead ? [{ label: 'Lead', tone: 'info' as const }] : []),
    ...(agent.hasKey ? [] : [{ label: MISSING_KEY, tone: 'warning' as const }]),
  ]
}

// `API key` in the old wording is `kunci API` here (G-20); `token MCP` stays.
export const MISSING_KEY = 'Kunci API belum diisi'
export const CHAT_ROLES_LABEL = 'Bisa diajak chat oleh'
export const CHAT_ROLES_NONE = 'Belum ada peran'
export const DAILY_AI_PATH = '/?page=ai'
