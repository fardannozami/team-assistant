import { useCallback, useSyncExternalStore } from 'react'

/** Whether a media query matches now, kept in sync; false where there is no window (server render, tests). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    if (typeof window === 'undefined' || !window.matchMedia) return () => {}
    const list = window.matchMedia(query)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])
  const read = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false)
  return useSyncExternalStore(subscribe, read, () => false)
}

/** The breakpoints of the redesign (§3.3): phone < 768, tablet 768–1279, desktop ≥ 1280. */
export const PHONE = '(max-width: 767px)'
/** Below the two-column desktop drawer (< 1024px): the TaskDetailDrawer is one column with a summary bar. */
export const COMPACT = '(max-width: 1023px)'
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
