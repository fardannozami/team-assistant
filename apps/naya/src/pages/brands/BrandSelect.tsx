import { useEffect } from 'react'
import { useMe } from '../../access.ts'
import { useBrands } from './brand-model.ts'

/**
 * Which brand the work is for: its Brand Bible goes into the agents' prompt. Give it 'auto' to start
 * on the default brand. Hidden for those who cannot see brands, or while there are none.
 */
export function BrandSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const me = useMe()
  const sees = Boolean(me?.can.see.brands)
  const request = useBrands()
  const brands = sees && request.status === 'ready' ? request.data.brands : []
  const fallback = brands.find((brand) => brand.isDefault)?.id
  // 'auto' until the list arrives; then the default brand, if any ('' for none).
  const settled = !sees || request.status !== 'pending'
  useEffect(() => { if (value === 'auto' && settled) onChange(fallback ?? '') }, [value, settled, fallback, onChange])
  if (!sees || brands.length === 0) return null
  return <label className="select-label">Brand <select value={value === 'auto' ? '' : value} onChange={(event) => onChange(event.target.value)}>
    <option value="">Tanpa brand</option>
    {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}{brand.isDefault ? ' (default)' : ''}</option>)}
  </select></label>
}
