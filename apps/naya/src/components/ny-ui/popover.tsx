import * as PopoverPrimitive from '@radix-ui/react-popover'
import type { ComponentProps } from 'react'
import { markFocusRestore } from './focus-restore.ts'

// Non-modal popover on Radix: Escape and a click outside close it, focus moves in on open and back to
// the trigger on close, and the panel flips/shifts to stay on screen. Use Popover (Root),
// PopoverTrigger asChild around a <Button>, PopoverContent for the panel, PopoverClose for "Tutup".
// Closing hands focus back to the trigger without lighting its Tooltip (G-59, focus-restore.ts).

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger
export const PopoverClose = PopoverPrimitive.Close

export function PopoverContent({ className, align = 'start', sideOffset = 6, collisionPadding = 12, onCloseAutoFocus, ...props }: ComponentProps<typeof PopoverPrimitive.Content>) {
  return <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content className={['ny-popover', className].filter(Boolean).join(' ')} align={align} sideOffset={sideOffset} collisionPadding={collisionPadding}
      onCloseAutoFocus={(event) => { markFocusRestore(); onCloseAutoFocus?.(event) }} {...props}/>
  </PopoverPrimitive.Portal>
}
