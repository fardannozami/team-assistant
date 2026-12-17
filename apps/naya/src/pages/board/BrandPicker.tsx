import { useEffect } from 'react'
import { useMe } from '../../access.ts'
import { Select } from '../../components/ny-ui/index.ts'
import { useBrands } from '../brands/brand-model.ts'
import { brandOptionLabel } from '../brands/brand-page-model.ts'

/** Radix Select values cannot be '': "Tanpa brand" travels as this word. */
const NO_BRAND = 'none'

/**
 * Which brand the work is for (its Brand Bible goes into the agents' prompt), on the Radix Select. Same rules
 * as the legacy BrandSelect (LEGACY-HOLD, kept for the Kantor overlay): give it 'auto' to start on the default
 * brand once the list arrives ('' for none); hidden for those who cannot see brands, or while there are none.
 */
export function BrandPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const me = useMe()
  const sees = Boolean(me?.can.see.brands)
  const request = useBrands()
  const brands = sees && request.status === 'ready' ? request.data.brands : []
  const fallback = brands.find((brand) => brand.isDefault)?.id
  const settled = !sees || request.status !== 'pending'
  useEffect(() => { if (value === 'auto' && settled) onChange(fallback ?? '') }, [value, settled, fallback, onChange])
  if (!sees || brands.length === 0) return null
  return <div className="ny-field">
    <span className="ny-label">Brand</span>
    <Select className="ny-field-select" label="Brand" value={value && value !== 'auto' ? value : NO_BRAND} onValueChange={(next) => onChange(next === NO_BRAND ? '' : next)}
      options={[{ value: NO_BRAND, label: 'Tanpa brand', textValue: 'Tanpa brand' }, ...brands.map((brand) => {
        // "Digdaya (Utama)": the default brand under the name Panduan Brand gives it (R-F6 #9).
        const text = brandOptionLabel(brand)
        return { value: brand.id, label: text, textValue: text }
      })]}/>
  </div>
}
