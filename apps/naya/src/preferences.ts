import { useEffect, useState } from 'react'

export type Theme = 'dark' | 'light'

function readStored(key: string): string | null {
  try { return window.localStorage.getItem(key) } catch { return null }
}

function writeStored(key: string, value: string): void {
  try { window.localStorage.setItem(key, value) } catch { /* storage may be blocked */ }
}

/** A stored choice wins; otherwise light (the default for everyone, also on Kantor; G-15). */
export function initialTheme(): Theme {
  if (typeof window === 'undefined') return 'light'
  const stored = readStored('naya.theme')
  return stored === 'light' || stored === 'dark' ? stored : 'light'
}

/** Theme preference, remembered per browser. */
export function usePreferences() {
  const [theme, setTheme] = useState<Theme>(initialTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    writeStored('naya.theme', theme)
  }, [theme])

  return {
    theme,
    toggleTheme: () => setTheme((value) => (value === 'dark' ? 'light' : 'dark')),
  }
}
