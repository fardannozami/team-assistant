import { X } from 'lucide-react'
import { CARD_ICON } from '../../components/ny-ui/index.ts'
import type { FilterChip } from './board-model.ts'

/** One removable chip per active filter value, plus "Reset semua" (§4.3). Nothing when no filter is on. Papan Tugas and Tugas Saya. */
export function ActiveFilterChips<F>({ chips, onChange, onReset }: { chips: FilterChip<F>[]; onChange: (next: F) => void; onReset: () => void }) {
  if (!chips.length) return null
  return <div className="ny-chips" role="group" aria-label="Filter aktif">
    {chips.map((chip) => <button key={chip.id} type="button" className="ny-chip-remove" onClick={() => onChange(chip.next)} aria-label={`Hapus filter ${chip.label}`}>
      <span className="ny-chip-label">{chip.label}</span><X {...CARD_ICON}/>
    </button>)}
    <button type="button" className="ny-link-button" onClick={onReset}>Reset semua</button>
  </div>
}
