import type { NayaPool, Member } from '../../../types.ts'
import { Select } from '../../../components/ny-ui/index.ts'
import { picFromSelect, picSelectOptions, picSelectValue } from './detail-model.ts'

/**
 * A team member picker on the Radix Select (the legacy PicSelect is native): grouped by team, the most
 * available first. With `autoPool` the first option is "Otomatis" (the most available member of that
 * pool, chosen when the AI hands the card over), else "Belum ada". With `teams` a whole team can be picked.
 * `onChange` gets an employee id, "all:design" / "all:development", or null for auto / nobody.
 */
export function PicPicker({ label, value, people, onChange, disabled, autoPool, teams }: {
  label: string
  value: string | null
  people: Member[]
  onChange: (pic: string | null) => void
  disabled?: boolean
  autoPool?: NayaPool | null
  teams?: boolean
}) {
  return <div className="ny-field">
    <span className="ny-label">{label}</span>
    <Select className="ny-field-select" label={label} value={picSelectValue(value, autoPool)} disabled={disabled}
      onValueChange={(next) => onChange(picFromSelect(next))} options={picSelectOptions(people, { autoPool, teams })}/>
  </div>
}
