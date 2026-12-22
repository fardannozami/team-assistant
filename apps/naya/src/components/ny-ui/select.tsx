import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { CARD_ICON, CONTROL_ICON } from './icon.ts'
import { Spinner } from './spinner.tsx'

export interface SelectOption {
  value: string
  label: ReactNode
  /** Plain text for typeahead when `label` is not a string. */
  textValue?: string
  /** Options with the same `group` that sit next to each other share one labelled group in the list. */
  group?: string
}

/** Consecutive options with the same `group` become one group; options without one stay loose. */
function grouped(options: SelectOption[]): { name: string | undefined; items: SelectOption[] }[] {
  const result: { name: string | undefined; items: SelectOption[] }[] = []
  for (const option of options) {
    const last = result[result.length - 1]
    if (last && last.name === option.group) last.items.push(option)
    else result.push({ name: option.group, items: [option] })
  }
  return result
}

/**
 * A single-choice select built on Radix (replaces the native <select> so the chevron, the list and the
 * focus ring look the same in Light and Dark). Trigger on the control scale; the list opens below in a
 * portal, keyboard and typeahead included. `label` is the accessible name (visually hidden).
 * Values must not be '' (a Radix rule). Options may carry a `group` for a labelled section of the list.
 * `pending`: the choice is being saved. The trigger keeps its size and the value just picked, locks (no second
 * change meanwhile), says `aria-busy`, and shows a spinner where the chevron was. It is not dimmed like a
 * disabled field, since it is working, not unavailable. A field that saves on change: SelectField.
 */
export function Select({ value, onValueChange, options, label, className, disabled, pending = false }: {
  value: string
  onValueChange: (value: string) => void
  options: SelectOption[]
  label: string
  className?: string
  disabled?: boolean
  pending?: boolean
}) {
  const item = (option: SelectOption) => <SelectPrimitive.Item key={option.value} value={option.value} className="ny-select-item" textValue={option.textValue}>
    <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="ny-select-check"><Check {...CARD_ICON}/></SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>
  return <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled || pending}>
    <SelectPrimitive.Trigger className={['ny-select-trigger', className].filter(Boolean).join(' ')} aria-label={label} aria-busy={pending || undefined} data-pending={pending ? '' : undefined}>
      <span className="ny-select-value"><SelectPrimitive.Value/></span>
      <SelectPrimitive.Icon className="ny-select-chevron">{pending ? <Spinner/> : <ChevronDown {...CONTROL_ICON}/>}</SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content className="ny-select-content" position="popper" side="bottom" align="start" sideOffset={4} collisionPadding={12}>
        <SelectPrimitive.Viewport className="ny-select-viewport">
          {grouped(options).map((group, index) => group.name
            ? <SelectPrimitive.Group key={`${group.name}-${index}`}>
              <SelectPrimitive.Label className="ny-select-label">{group.name}</SelectPrimitive.Label>
              {group.items.map(item)}
            </SelectPrimitive.Group>
            : group.items.map(item))}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  </SelectPrimitive.Root>
}
