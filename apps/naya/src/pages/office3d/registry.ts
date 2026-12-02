import type { MutableRefObject } from 'react'

export type Registry<T> = MutableRefObject<Map<string, T>>

export function register<T>(registry: Registry<T>, key: string) {
  return (value: T | null) => { if (value) registry.current.set(key, value); else registry.current.delete(key) }
}
