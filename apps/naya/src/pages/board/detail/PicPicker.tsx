import type { NayaPool, Member } from '../../../types.ts'
import { SelectField } from '../../../components/ny-ui/index.ts'
import { picFromSelect, picSelectOptions, picSelectValue } from './detail-model.ts'

/**
 * A team member picker on the Radix Select (the legacy PicSelect is native): grouped by team, the most
 * available first. With `autoPool` the first option is "Otomatis" (the most available member of that
 * pool, chosen when the AI hands the card over), else "Belum ada". With `teams` a whole team can be picked.
 * `onChange` gets an employee id, "all:design" / "all:development", or null for auto / nobody. When it returns
 * a promise (the request that saves it), the picker shows the new choice and waits ("Menyimpan…", a spinner
 * instead of the chevron) until it settles: SelectField, the pending pattern of every saving dropdown.
 */
export function PicPicker({ label, value, people, onChange, disabled, autoPool, teams }: {
  label: string
  value: string | null
  people: Member[]
  onChange: (pic: string | null) => void | Promise<unknown>
  disabled?: boolean
  autoPool?: NayaPool | null
  teams?: boolean
}) {
  return <SelectField label={label} value={picSelectValue(value, autoPool)} disabled={disabled}
    onValueChange={(next) => onChange(picFromSelect(next))} options={picSelectOptions(people, { autoPool, teams })}/>
}
