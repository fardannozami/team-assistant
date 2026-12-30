export const navigation = ['Office', 'My Tasks', 'Task Board', 'Agents', 'Content', 'Jobs', 'Radar', 'Ideas', 'Brands', 'Settings'] as const
export type Page = typeof navigation[number]

/** The page shown when the address names no page (or an unknown one). */
export const HOME: Page = 'Office'

/** Menu names; the page ids (and their #/ addresses) stay as upstream Ruang has them. */
const LABELS: Record<Page, string> = {
  Office: 'Kantor',
  'My Tasks': 'Tugas Saya',
  Agents: 'Agent',
  'Task Board': 'Papan Tugas',
  Content: 'Konten',
  Jobs: 'Job Analyzer',
  Radar: 'Job Radar',
  Ideas: 'Cek Laku',
  Brands: 'Panduan Brand',
  Settings: 'Pengaturan',
}

type View = 'agents' | 'videos' | 'jobs' | 'radar' | 'ideas' | 'brands'
/** A view missing from the answer (an API older than the page) counts as not allowed. */
export type Views = Partial<Record<View, boolean>>

/** Pages only some roles see: Agent, Konten, Job Analyzer, Job Radar, Cek Laku and Brand Bible. */
const VIEW_OF: Partial<Record<Page, View>> = { Agents: 'agents', Content: 'videos', Jobs: 'jobs', Radar: 'radar', Ideas: 'ideas', Brands: 'brands' }

/** Whether a person with these views may open the page (everyone sees the others). */
export function canOpen(page: Page, see: Views | undefined): boolean {
  const view = VIEW_OF[page]
  return !view || !!see?.[view]
}

export function pageLabel(page: Page): string {
  return LABELS[page]
}

export function pageSlug(page: Page): string {
  return page.toLowerCase().replace(/\s+/g, '-')
}

export function pageFromHash(hash: string): Page {
  const slug = hash.replace(/^#\/?/, '').split('/')[0].toLowerCase()
  // The Dashboard's statistics now live in the Office HUD and panel.
  // Pemakaian and Kalender are no longer pages; their panels stay in the Office.
  if (slug === 'dashboard') return 'Office'
  // Video Reels became Konten (blog, post sosmed and reels).
  if (slug === 'video') return 'Content'
  return navigation.find((page) => pageSlug(page) === slug) ?? HOME
}

/** A card named in the address, as WhatsApp links give it: `#/my-tasks/<board>/<task id>`. */
export function cardFromHash(hash: string): { board: string; id: string } | null {
  const [, board, id] = hash.replace(/^#\/?/, '').split('/')
  if (!board || !id) return null
  try {
    return { board: decodeURIComponent(board), id: decodeURIComponent(id) }
  } catch {
    return null
  }
}

/** A check named in the address, as WhatsApp links give it: `#/ideas/<id>`. */
export function ideaFromHash(hash: string): string | undefined {
  return /^#\/?ideas\/([0-9a-f-]{36})$/i.exec(hash)?.[1]
}

/** The address of a card in Tugas Saya (what WhatsApp links and "Lanjut" open). */
export function cardHash(board: string, id: string): string {
  return `#/my-tasks/${encodeURIComponent(board)}/${encodeURIComponent(id)}`
}
