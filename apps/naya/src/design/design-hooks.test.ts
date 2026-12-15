import { describe, expect, it } from 'vitest'
import { isTypingTarget, shortcutAllowed } from './use-hotkeys.ts'
import { activeKeyOf, gridMove } from './use-roving-grid.ts'

describe('roving grid', () => {
  // Columns of 3, 0, 1 and 2 cards.
  const lengths = [3, 0, 1, 2]

  it('moves within a column and stops at its ends', () => {
    expect(gridMove(lengths, { column: 0, row: 0 }, 'ArrowDown')).toEqual({ column: 0, row: 1 })
    expect(gridMove(lengths, { column: 0, row: 2 }, 'ArrowDown')).toBeNull()
    expect(gridMove(lengths, { column: 0, row: 0 }, 'ArrowUp')).toBeNull()
    expect(gridMove(lengths, { column: 0, row: 1 }, 'Home')).toEqual({ column: 0, row: 0 })
    expect(gridMove(lengths, { column: 0, row: 1 }, 'End')).toEqual({ column: 0, row: 2 })
  })

  it('jumps over empty columns and clamps the row', () => {
    expect(gridMove(lengths, { column: 0, row: 2 }, 'ArrowRight')).toEqual({ column: 2, row: 0 })
    expect(gridMove(lengths, { column: 2, row: 0 }, 'ArrowLeft')).toEqual({ column: 0, row: 0 })
    expect(gridMove(lengths, { column: 2, row: 0 }, 'ArrowRight')).toEqual({ column: 3, row: 0 })
    expect(gridMove(lengths, { column: 3, row: 1 }, 'ArrowRight')).toBeNull()
    expect(gridMove(lengths, { column: 3, row: 1 }, 'Enter')).toBeNull()
  })

  it('keeps one Tab stop: the remembered card while it is there, else the first card', () => {
    expect(activeKeyOf([[], ['b', 'c']], 'c')).toBe('c')
    expect(activeKeyOf([[], ['b', 'c']], 'gone')).toBe('b')
    expect(activeKeyOf([[], []], undefined)).toBeUndefined()
  })
})

describe('page shortcuts', () => {
  const key = (patch: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented'>> & { target?: unknown } = {}) =>
    ({ ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, ...patch }) as Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'target'>
  const element = (tagName: string, editable = false) => ({ tagName, isContentEditable: editable }) as unknown as EventTarget
  const page = (dialog: boolean) => ({ querySelector: (selector: string) => (dialog && selector === '[role="dialog"]' ? {} : null) }) as unknown as ParentNode

  it('ignores keys typed into fields, with modifiers, or under a dialog', () => {
    expect(isTypingTarget(element('INPUT'))).toBe(true)
    expect(isTypingTarget(element('DIV', true))).toBe(true)
    expect(isTypingTarget(element('BUTTON'))).toBe(false)
    // The Radix board switcher: letters pick a board by typeahead, so "f"/"n" must not fire shortcuts.
    expect(isTypingTarget({ tagName: 'BUTTON', isContentEditable: false, getAttribute: (name: string) => (name === 'role' ? 'combobox' : null) } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget(null)).toBe(false)
    expect(shortcutAllowed(key(), page(false))).toBe(true)
    expect(shortcutAllowed(key({ target: element('TEXTAREA') }), page(false))).toBe(false)
    expect(shortcutAllowed(key({ ctrlKey: true }), page(false))).toBe(false)
    expect(shortcutAllowed(key({ defaultPrevented: true }), page(false))).toBe(false)
    expect(shortcutAllowed(key(), page(true))).toBe(false)
  })
})
