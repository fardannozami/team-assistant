import { createContext, useContext, useEffect } from 'react'

// A half-written answer, feedback note or comment must not vanish because someone clicked the dimmed
// board behind the drawer (G-46 for the drawer). Forms report whether they hold text through `useDraft`;
// the drawer's DraftGuard lets a click outside close it only while none does. Escape and the close button
// always close.

export interface Guard { setDirty: (key: string, dirty: boolean) => void }
export const DraftContext = createContext<Guard | null>(null)

/** A form calls this with its own key and whether it holds unsent text; it clears itself on unmount. */
export function useDraft(key: string, dirty: boolean): void {
  const guard = useContext(DraftContext)
  useEffect(() => {
    guard?.setDirty(key, dirty)
    return () => guard?.setDirty(key, false)
  }, [guard, key, dirty])
}
