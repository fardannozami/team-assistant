import { useCallback, useRef, useState, type KeyboardEvent } from 'react'

// Roving tabindex over columns of cards (NAYA_REDESIGN_RULES.md §6.3): one card is in the Tab order;
// arrows move between cards, Left/Right to the nearest non-empty neighbouring column at the same row.

export interface GridPosition { column: number; row: number }

export const GRID_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'] as const

/** Where a key moves from `at`, given each column's length; null when it does not move. */
export function gridMove(lengths: number[], at: GridPosition, key: string): GridPosition | null {
  const length = lengths[at.column] ?? 0
  const clampRow = (column: number) => Math.min(at.row, (lengths[column] ?? 1) - 1)
  const across = (step: 1 | -1) => {
    for (let column = at.column + step; column >= 0 && column < lengths.length; column += step) {
      if ((lengths[column] ?? 0) > 0) return { column, row: clampRow(column) }
    }
    return null
  }
  switch (key) {
    case 'ArrowDown': return at.row + 1 < length ? { column: at.column, row: at.row + 1 } : null
    case 'ArrowUp': return at.row > 0 ? { column: at.column, row: at.row - 1 } : null
    case 'Home': return at.row > 0 ? { column: at.column, row: 0 } : null
    case 'End': return at.row < length - 1 ? { column: at.column, row: length - 1 } : null
    case 'ArrowRight': return across(1)
    case 'ArrowLeft': return across(-1)
    default: return null
  }
}

/** The card that holds the Tab stop: the remembered one if it is still there, else the first card. */
export function activeKeyOf(columns: string[][], remembered: string | undefined): string | undefined {
  if (remembered && columns.some((keys) => keys.includes(remembered))) return remembered
  return columns.find((keys) => keys.length)?.[0]
}

export interface RovingGrid {
  activeKey: string | undefined
  /** Ref callback for the card with this key. */
  register: (key: string) => (element: HTMLElement | null) => void
  /** On a card: arrows/Home/End move focus (callers may handle a key first, e.g. Left/Right on the mobile tabs). */
  onKeyDown: (event: KeyboardEvent<HTMLElement>, key: string) => void
  onFocus: (key: string) => void
}

export function useRovingGrid(columns: string[][]): RovingGrid {
  const [remembered, setRemembered] = useState<string>()
  const nodes = useRef(new Map<string, HTMLElement>())
  const activeKey = activeKeyOf(columns, remembered)
  const register = useCallback((key: string) => (element: HTMLElement | null) => {
    if (element) nodes.current.set(key, element)
    else nodes.current.delete(key)
  }, [])
  const onKeyDown = (event: KeyboardEvent<HTMLElement>, key: string) => {
    if (!(GRID_KEYS as readonly string[]).includes(event.key)) return
    const column = columns.findIndex((keys) => keys.includes(key))
    if (column < 0) return
    event.preventDefault()
    const next = gridMove(columns.map((keys) => keys.length), { column, row: columns[column]!.indexOf(key) }, event.key)
    const target = next && columns[next.column]?.[next.row]
    if (!target) return
    setRemembered(target)
    nodes.current.get(target)?.focus()
  }
  return { activeKey, register, onKeyDown, onFocus: setRemembered }
}
