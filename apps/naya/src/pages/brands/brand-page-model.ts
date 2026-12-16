import type { Brand } from './brand-model.ts'
import { DEFAULT_LABEL } from './brand-labels.ts'

// The list side of Panduan Brand (Fase 6A), as pure functions: which brands to show and which one is open.

/** The editor's selection: a brand id, or a brand being written. */
export type Selection = string | 'new' | undefined
export const NEW: Selection = 'new'

/**
 * The list the page shows. `saved` are the brands this page saved, oldest first, kept until the list catches up:
 * when the refresh after a save fails ("basi"), a brand is still there (a new one would otherwise vanish, R-F6
 * #12). `removed` are the brands this page deleted, kept out for the same reason. A saved default clears the
 * others' flag, as the API does. Default first, like the API's own order (a stable sort keeps the rest in place).
 */
export function mergeBrands(list: Brand[], saved: Brand[] = [], removed: string[] = []): Brand[] {
  let brands = list.filter((brand) => !removed.includes(brand.id))
  for (const own of saved) {
    if (removed.includes(own.id)) continue
    const listed = brands.find((brand) => brand.id === own.id)
    if (listed && (own.updatedAt ?? '') <= (listed.updatedAt ?? '')) continue
    brands = listed ? brands.map((brand) => (brand.id === own.id ? own : brand)) : [...brands, own]
    if (own.isDefault) brands = brands.map((brand) => (brand.id !== own.id && brand.isDefault ? { ...brand, isDefault: false } : brand))
  }
  return [...brands].sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}

/** Remember a brand this page saved: the newest copy of each id, in the order they were saved. */
export function remember(saved: Brand[], brand: Brand): Brand[] {
  return [...saved.filter((own) => own.id !== brand.id), brand]
}

/** The brand open in the editor: the chosen one, else the first (the default comes first). */
export function currentBrand(brands: Brand[], selected: Selection): Brand | null {
  if (selected === NEW) return null
  return brands.find((brand) => brand.id === selected) ?? brands[0] ?? null
}

/** "Digdaya (Utama)": a brand's name in a picker. */
export function brandOptionLabel(brand: Pick<Brand, 'name' | 'isDefault'>): string {
  return `${brand.name}${brand.isDefault ? ` (${DEFAULT_LABEL})` : ''}`
}

/** Clamp a completeness score to 0–100 for the meter. */
export const percent = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
