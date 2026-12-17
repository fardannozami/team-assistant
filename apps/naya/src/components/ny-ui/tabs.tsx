import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ComponentProps } from 'react'

// Tabs on Radix (roles tablist/tab/tabpanel, arrow keys, Home/End, roving focus), styled as an
// underline tab row on the control scale. Ready for the Fase 3 drawer tabs (Komentar Tim, Catatan
// Agent, Riwayat); the board's phone column tabs keep their own grid-aware keyboard handling.

export const Tabs = TabsPrimitive.Root

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={['ny-tabs-list', className].filter(Boolean).join(' ')} {...props}/>
}

// Radix focuses a trigger from script on mousedown, and Chromium shows the keyboard ring for a scripted
// focus when nothing had focus before (e.g. the first click after load). A trigger picked with the
// pointer is marked `data-pointer-focus` (ring hidden in ny-primitives.css) until a key is pressed on it
// or it loses focus; arrow keys move focus to another trigger, which shows the ring as usual.
export function TabsTrigger({ className, onPointerDown, onKeyDown, onBlur, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger className={['ny-tabs-trigger', className].filter(Boolean).join(' ')}
    onPointerDown={(event) => { event.currentTarget.dataset.pointerFocus = ''; onPointerDown?.(event) }}
    onKeyDown={(event) => { delete event.currentTarget.dataset.pointerFocus; onKeyDown?.(event) }}
    onBlur={(event) => { delete event.currentTarget.dataset.pointerFocus; onBlur?.(event) }}
    {...props}/>
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={['ny-tabs-content', className].filter(Boolean).join(' ')} {...props}/>
}
