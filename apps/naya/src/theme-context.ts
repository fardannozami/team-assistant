// One theme state for the whole signed-in app (NAYA_REDESIGN_RULES.md §3.2, R-F6 #14). usePreferences() keeps
// its state per instance, so it is called exactly once, here, and shared through context: the toggle in the
// top bar and the Terang/Gelap choice in Pengaturan read and write the same value. preferences.ts is unchanged
// (it is a coupling module of Kantor, §1.4). Plain .ts (createElement, no JSX) so this file may export the
// provider, the context and the hook together.

import { createContext, createElement, useContext, type ReactNode } from 'react'
import { usePreferences, type Theme } from './preferences.ts'

export interface ThemeState {
  theme: Theme
  toggleTheme: () => void
  /** Picks a theme outright (Pengaturan); a no-op when it is already the current one. */
  setTheme: (next: Theme) => void
}

export const ThemeContext = createContext<ThemeState | null>(null)

/** Owns the only usePreferences() instance; mount it once, around the signed-in shell (App.tsx). */
export function ThemeProvider({ children }: { children?: ReactNode }) {
  const { theme, toggleTheme } = usePreferences()
  const value: ThemeState = { theme, toggleTheme, setTheme: (next) => { if (next !== theme) toggleTheme() } }
  return createElement(ThemeContext.Provider, { value }, children)
}

/** The shared theme state; throws outside ThemeProvider, since a second local state would drift (§3.2). */
export function useTheme(): ThemeState {
  const state = useContext(ThemeContext)
  if (!state) throw new Error('useTheme() needs a <ThemeProvider> (App.tsx).')
  return state
}
