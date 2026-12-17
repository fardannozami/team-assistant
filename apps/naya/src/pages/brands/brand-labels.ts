import type { BadgeTone } from '../../components/ny-ui/index.ts'
import type { BrandInput, ClaimStatus } from './brand-model.ts'

// Panduan Brand (Fase 6A, NAYA_REDESIGN_RULES.md §5.5 + R-F6): the words the page shows. brand-model.ts stays
// frozen (LEGACY-HOLD), so the display labels of its values live here. API values never change: `language`
// stays 'id'/'en', `address` stays the three Indonesian forms, a claim's status stays its enum.

export const PAGE = 'Panduan Brand'

/** The default brand (`isDefault`): "Utama" everywhere in the redesign (rail, badge, pickers). */
export const DEFAULT_LABEL = 'Utama'

/** The seven sections of the editor, titles as the page always had them (§5.5). */
export const SECTIONS = [
  { id: 'identity', title: 'Identitas perusahaan' },
  { id: 'voice', title: 'Gaya bahasa' },
  { id: 'services', title: 'Layanan & industri' },
  { id: 'words', title: 'Kata wajib & dilarang' },
  { id: 'claims', title: 'Klaim & angka yang boleh dipakai' },
  { id: 'visual', title: 'Aset visual' },
  { id: 'legal', title: 'Legal & portofolio' },
] as const

export const LANGUAGE_OPTIONS: { value: BrandInput['language']; label: string }[] = [
  { value: 'id', label: 'Indonesia' },
  { value: 'en', label: 'Inggris' },
]

/** Claim statuses in the order the select lists them, with the badge tone of each. */
export const CLAIM_META: Record<ClaimStatus, { label: string; tone: BadgeTone }> = {
  allowed: { label: 'Boleh dipakai', tone: 'success' },
  needs_proof: { label: 'Butuh bukti', tone: 'warning' },
  per_client: { label: 'Per klien (izin tertulis)', tone: 'info' },
}
export const CLAIM_ORDER: ClaimStatus[] = ['allowed', 'needs_proof', 'per_client']

/** The three tone scales: 0 is the left word, 10 the right one (nayaBrandSchema). */
export const TONE_SCALES = [
  { key: 'toneFormal', left: 'Formal', right: 'Santai' },
  { key: 'toneTechnical', left: 'Teknis', right: 'Awam' },
  { key: 'toneWarm', left: 'Hangat', right: 'Lugas' },
] as const satisfies readonly { key: keyof BrandInput; left: string; right: string }[]

/** "4/10, condong Formal": what a screen reader says for a tone slider. */
export function toneValueText(value: number, left: string, right: string): string {
  const lean = value < 5 ? `condong ${left}` : value > 5 ? `condong ${right}` : 'seimbang'
  return `${value} dari 10, ${lean}`
}

/** A new colour starts as this (brand data, the same default the page always used; not a UI colour). */
export const NEW_COLOR = '#1F6FEB'

/** The delete question, word for word as the old window.confirm asked it (§6.1 K), split title / description. */
export const deleteTitle = (name: string) => `Hapus brand ${name}?`
export const DELETE_DESCRIPTION = 'Instruksi dan konten lama tetap ada, tapi tidak lagi memakai Panduan Brand ini.'

export const SAVED_TEXT = 'Tersimpan. Berlaku untuk instruksi dan konten berikutnya.'
export const READ_ONLY_TEXT = 'Hanya Owner, Admin, dan PM yang bisa mengubah Panduan Brand.'
export const AGENT_NOTE = 'Dibaca agent setiap kali menulis atau mendesain untuk brand ini: dari Instruksi ke Naya dan Konten.'
