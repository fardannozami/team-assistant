import { useState } from 'react'
import { Select, type SelectOption } from './select.tsx'

/** What the field says beside its label while a change is being saved. */
export const SAVING_LABEL = 'Menyimpan…'

/**
 * A labelled Select that saves as soon as it changes (a PIC, the next team…): the pending pattern for every
 * dropdown that fires a request. When `onValueChange` returns a promise, the field shows the new choice at once,
 * locks with a spinner where the chevron was (`aria-busy`), and says "Menyimpan…" beside its label (a polite
 * status) until the promise settles. Then `value` from the props takes over again: the saved choice, or the old
 * one when saving failed (the caller says why). A plain function (no promise) changes the value without any of
 * this. Only this field waits; the fields around it stay as they are.
 *
 * `status` is a quiet note in the same place (e.g. "Memuat daftar…") that does not lock the field. The label row
 * keeps one line, so the field never moves when the note comes or goes.
 */
export function SelectField({ label, value, options, onValueChange, disabled, status, className }: {
  label: string
  value: string
  options: SelectOption[]
  onValueChange: (value: string) => void | Promise<unknown>
  disabled?: boolean
  status?: string
  className?: string
}) {
  // The value being saved, shown in place of `value` until the request is over.
  const [saving, setSaving] = useState<string>()
  const pending = saving !== undefined
  const change = (next: string) => {
    const result = onValueChange(next)
    if (!result) return
    setSaving(next)
    void result.then(() => setSaving(undefined), () => setSaving(undefined))
  }
  return <div className={['ny-field', className].filter(Boolean).join(' ')} data-pending={pending || undefined}>
    <span className="ny-label-row">
      <span className="ny-label">{label}</span>
      <span className="ny-field-status" role="status">{pending ? SAVING_LABEL : status}</span>
    </span>
    <Select className="ny-field-select" label={label} value={saving ?? value} options={options} onValueChange={change} disabled={disabled} pending={pending}/>
  </div>
}
