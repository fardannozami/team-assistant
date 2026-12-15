import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ComponentProps } from 'react'

// Tabs on Radix (roles tablist/tab/tabpanel, arrow keys, Home/End, roving focus), styled as an
// underline tab row on the control scale. Ready for the Fase 3 drawer tabs (Komentar Tim, Catatan
// Agent, Riwayat); the board's phone column tabs keep their own grid-aware keyboard handling.

export const Tabs = TabsPrimitive.Root

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={['ny-tabs-list', className].filter(Boolean).join(' ')} {...props}/>
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger className={['ny-tabs-trigger', className].filter(Boolean).join(' ')} {...props}/>
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={['ny-tabs-content', className].filter(Boolean).join(' ')} {...props}/>
}
