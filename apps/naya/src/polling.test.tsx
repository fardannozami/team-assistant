// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePolling, type Polled } from './polling.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren() })

describe('usePolling', () => {
  it('ignores a response for the previous path and resets to pending on a path change', async () => {
    const pending = new Map<string, (body: unknown) => void>()
    vi.stubGlobal('fetch', vi.fn((url: string) => new Promise<Response>((resolve) => {
      pending.set(url.split('/naya/')[1]!, (body) => resolve(new Response(JSON.stringify(body))))
    })))
    let seen: Polled<{ name: string }> | undefined
    function Probe({ path }: { path: string }) {
      seen = usePolling<{ name: string }>(path, 0)
      return null
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')))

    await act(async () => { root.render(<Probe path="/api/a"/>) })
    await act(async () => { pending.get('a')!({ name: 'a' }) })
    expect(seen).toMatchObject({ status: 'ready', data: { name: 'a' } })

    // Request for b starts; a late answer for an older a request must not land.
    await act(async () => { root.render(<Probe path="/api/b"/>) })
    expect(seen?.status).toBe('pending')
    pending.delete('a')
    await act(async () => { root.render(<Probe path="/api/c"/>) })
    await act(async () => { pending.get('b')!({ name: 'b' }) })
    expect(seen?.status).toBe('pending')
    await act(async () => { pending.get('c')!({ name: 'c' }) })
    expect(seen).toMatchObject({ status: 'ready', data: { name: 'c' } })

    act(() => root.unmount())
  })
})
