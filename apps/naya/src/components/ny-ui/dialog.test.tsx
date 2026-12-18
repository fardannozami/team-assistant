// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog } from './dialog.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.replaceChildren() })

// Kantor spike (K0): OfficeDetail is checked by static-render tests (office-detail, team), which a portal never
// shows. `portal={false}` must give the same accessible dialog in place, in a static render and in the browser.

const sheet = (portal: boolean) => <Dialog portal={portal} onOpenChange={() => {}} variant="sheet" title="coder" eyebrow="DETAIL AGENT" closeLabel="Tutup detail coder">
  <p>Review office behavior</p>
</Dialog>

describe('Dialog portal={false}', () => {
  it('renders the whole accessible dialog in a static render', () => {
    const markup = renderToStaticMarkup(sheet(false))
    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).toContain('data-state="open"')
    expect(markup).toContain('data-variant="sheet"')
    expect(markup).toContain('aria-label="Tutup detail coder"')
    expect(markup).toContain('class="ny-dialog-overlay"')
    expect(markup).toContain('DETAIL AGENT')
    expect(markup).toContain('Review office behavior')
    // The title is there; Radix links it (aria-labelledby) from a layout effect once the title has registered,
    // so that attribute only exists in the browser (checked below). No dangling description reference.
    expect(markup).toMatch(/<h2 id="[^"]+" class="ny-modal-title">coder<\/h2>/)
    expect(markup).not.toContain('aria-describedby')
  })

  it('adds closeClassName to the close button, next to its own class (Kantor keeps .office-close)', () => {
    const markup = renderToStaticMarkup(<Dialog portal={false} onOpenChange={() => {}} title="coder" closeLabel="Tutup detail coder" closeClassName="office-close"><p>x</p></Dialog>)
    expect(markup).toMatch(/<button type="button" class="ny-icon-btn ny-modal-close office-close" aria-label="Tutup detail coder"/)
    expect(renderToStaticMarkup(sheet(false))).toMatch(/class="ny-icon-btn ny-modal-close" aria-label/)
  })

  it('leaves the default (portal) unchanged: nothing in a static render', () => {
    expect(renderToStaticMarkup(sheet(true))).not.toContain('role="dialog"')
  })

  it('in the browser: stays in place, traps Tab, closes on Escape and gives focus back', async () => {
    const onOpenChange = vi.fn()
    function Harness() {
      const [open, setOpen] = useState(false)
      return <>
        <button type="button" id="opener" onClick={() => setOpen(true)}>Buka</button>
        {open && <Dialog portal={false} onOpenChange={(next) => { onOpenChange(next); setOpen(next) }} variant="sheet" title="coder" closeLabel="Tutup detail coder">
          <div role="tablist"><button type="button" role="tab" aria-selected="true">Ringkasan</button></div>
        </Dialog>}
      </>
    }
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => { root!.render(<Harness/>) })
    const opener = host.querySelector<HTMLButtonElement>('#opener')!
    opener.focus()
    await act(async () => { opener.click() })

    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog!.closest('#opener')).toBeNull()
    // In place: inside the host; <body> only gets Radix's two focus guards (as with a portal).
    expect([...document.body.children].filter((child) => child !== host && !child.hasAttribute('data-radix-focus-guard'))).toHaveLength(0)
    // Named by its title.
    const title = dialog!.querySelector('h2.ny-modal-title')!
    expect(dialog!.getAttribute('aria-labelledby')).toBe(title.id)
    expect(dialog!.getAttribute('aria-modal')).toBe('true')
    const close = dialog!.querySelector<HTMLButtonElement>('.ny-modal-close')!
    expect(document.activeElement).toBe(close)

    // Tab from the last control wraps to the first (close); Shift+Tab from close wraps back.
    const tab = dialog!.querySelector<HTMLButtonElement>('[role="tab"]')!
    tab.focus()
    const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    await act(async () => { tab.dispatchEvent(forward) })
    expect(forward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(close)
    const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
    await act(async () => { close.dispatchEvent(backward) })
    expect(backward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(tab)

    await act(async () => { tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    expect(document.activeElement).toBe(opener)
  })
})
