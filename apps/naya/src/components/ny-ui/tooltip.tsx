import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { useState, type ReactElement, type ReactNode } from 'react'
import { isRestoringFocus } from './focus-restore.ts'

/**
 * A short label on hover and keyboard focus (Radix), replacing `title` on icon buttons and toolbar
 * controls. The child must be one focusable element that accepts a ref (e.g. <Button>, <IconButton>).
 * It is a visual hint only: the child still needs its own accessible name. Each tooltip carries its
 * own provider, so no app-level wrapper is needed.
 * It does not open from the focus a closing Dialog/Popover hands back to its trigger (G-59).
 */
export function Tooltip({ content, children, side = 'bottom' }: { content: ReactNode; children: ReactElement; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  const [open, setOpen] = useState(false)
  return <TooltipPrimitive.Provider delayDuration={400} skipDelayDuration={200}>
    <TooltipPrimitive.Root open={open} onOpenChange={(next) => { if (next && isRestoringFocus()) return; setOpen(next) }}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content className="ny-tooltip" side={side} sideOffset={6} collisionPadding={8}>{content}</TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  </TooltipPrimitive.Provider>
}
