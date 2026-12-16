import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { DraftContext, type Guard } from './draft-context.ts'

/** Wrap the drawer content; `onChange` says whether any form inside holds unsent text (see draft-context.ts). */
export function DraftGuard({ children, onChange }: { children: ReactNode; onChange: (dirty: boolean) => void }) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set())
  const guard = useMemo<Guard>(() => ({
    setDirty: (key, dirty) => setKeys((current) => {
      if (current.has(key) === dirty) return current
      const next = new Set(current)
      if (dirty) next.add(key); else next.delete(key)
      return next
    }),
  }), [])
  useEffect(() => { onChange(keys.size > 0) }, [keys, onChange])
  return <DraftContext.Provider value={guard}>{children}</DraftContext.Provider>
}
