import { useEffect, useRef } from 'react'

// Page shortcuts (NAYA_REDESIGN_RULES.md §6.3): "/", "F", "N"… only while the page is mounted. The
// guard is the one App uses for "M": never while typing, with a modifier, or with a dialog open.

/**
 * True when the key belongs to what the person is typing in (an input, a select, rich text). A custom
 * select (Radix, role="combobox") counts too: letters there pick an option by typeahead.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false
  const element = target as HTMLElement
  return element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.getAttribute?.('role') === 'combobox'
}

/** Whether a page shortcut may act on this key press. */
export function shortcutAllowed(event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'target'>, root: ParentNode | null = typeof document === 'undefined' ? null : document): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false
  if (isTypingTarget(event.target)) return false
  return !root?.querySelector('[role="dialog"]')
}

/** Shortcuts by key ("/", "f", "n"; letters are matched case-insensitively). */
export type Hotkeys = Record<string, (event: KeyboardEvent) => void>

export function useHotkeys(keys: Hotkeys, enabled = true): void {
  const latest = useRef(keys)
  useEffect(() => { latest.current = keys })
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      const action = latest.current[event.key.length === 1 ? event.key.toLowerCase() : event.key]
      if (!action || !shortcutAllowed(event)) return
      event.preventDefault()
      action(event)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}
