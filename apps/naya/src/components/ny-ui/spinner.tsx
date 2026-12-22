import { Loader2 } from 'lucide-react'
import { CONTROL_ICON } from './icon.ts'

/**
 * The one "working" sign of the redesign: lucide `Loader2`, 16px like a control icon, drawn in `currentColor`
 * so it takes the colour of the button or field it sits in (Light and Dark). It turns while motion is allowed and
 * stands still under `prefers-reduced-motion` (ny-primitives.css). Decorative: the control says it is busy
 * (`aria-busy`), and a status text says what is happening.
 */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 {...CONTROL_ICON} className={['ny-spinner', className].filter(Boolean).join(' ')}/>
}
