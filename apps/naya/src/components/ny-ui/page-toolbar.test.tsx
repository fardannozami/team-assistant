// @vitest-environment happy-dom
import { act, createRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './confirm-dialog.tsx'
import { PageToolbar } from './page-toolbar.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.replaceChildren() })

async function render(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root!.render(node) })
  return host
}

describe('PageToolbar', () => {
  it('has a hidden h1, a labelled search with "/" and clear, and a quiet refresh', async () => {
    const onRefresh = vi.fn()
    const inputRef = createRef<HTMLInputElement>()
    function Harness() {
      const [query, setQuery] = useState('')
      return <PageToolbar heading="Konten" search={{ id: 's', value: query, onChange: setQuery, label: 'Cari konten', placeholder: 'Cari…', inputRef, shortcut: true }}
        sync={{ fetchedAt: '2026-12-16T03:00:00.000Z', stale: false, busy: false, onRefresh, scope: 'Konten' }} actions={<button type="button">Buat</button>}/>
    }
    const host = await render(<Harness/>)
    expect(host.querySelector('h1.ny-sr-only')?.textContent).toBe('Konten')
    expect(host.querySelector('label[for="s"]')?.textContent).toBe('Cari konten')
    expect(host.querySelector('.ny-pagebar-kbd')?.textContent).toBe('/')
    const refresh = host.querySelector<HTMLButtonElement>('.ny-pagebar-refresh-icon')!
    expect(refresh.getAttribute('aria-label')).toBe('Segarkan Konten')
    await act(async () => { refresh.click() })
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.ny-pagebar-end')?.textContent).toContain('Buat')

    const input = host.querySelector<HTMLInputElement>('#s')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'reel')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const clear = host.querySelector<HTMLButtonElement>('[aria-label="Hapus pencarian"]')!
    await act(async () => { clear.click() })
    expect(input.value).toBe('')
    expect(document.activeElement).toBe(input)
  })

  it('turns refresh into a warning button while stale, and waits while busy', async () => {
    const onRefresh = vi.fn()
    const host = await render(<PageToolbar heading="Agent" sync={{ fetchedAt: '2026-12-16T03:00:00.000Z', stale: true, busy: true, onRefresh, scope: 'Agent' }}/>)
    const button = host.querySelector<HTMLButtonElement>('.ny-pagebar-refresh[data-state="stale"]')!
    expect(button.textContent).toContain('Menyegarkan')
    await act(async () => { button.click() })
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('puts chips on their own row and leaves nothing for an empty one', async () => {
    const host = await render(<PageToolbar heading="Agent" chips={<span className="chip">Kata kunci</span>}/>)
    expect(host.querySelector('.ny-pagebar-meta')?.textContent).toBe('Kata kunci')
    expect(host.querySelector('.ny-pagebar-end')).toBeNull()
  })
})

describe('ConfirmDialog', () => {
  it('starts on Batal, confirms with the given label and cancels on Escape', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    await render(<ConfirmDialog title="Hapus konten?" description="Konten ini dihapus permanen." confirmLabel="Hapus" tone="danger" onConfirm={onConfirm} onCancel={onCancel}/>)
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Hapus konten?')
    expect(dialog.textContent).toContain('Konten ini dihapus permanen.')
    expect(document.activeElement?.textContent).toBe('Batal')
    const confirm = [...dialog.querySelectorAll('button')].find((button) => button.textContent === 'Hapus')!
    expect(confirm.className).toContain('ny-btn--danger')
    await act(async () => { confirm.click() })
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await act(async () => { dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('waits while busy and shows the error', async () => {
    const onCancel = vi.fn()
    await render(<ConfirmDialog title="Putuskan WordPress?" confirmLabel="Putuskan" busy error="API menjawab HTTP 500." onConfirm={() => {}} onCancel={onCancel}/>)
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('API menjawab HTTP 500.')
    expect([...dialog.querySelectorAll('.ny-confirm-actions button')].every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
    expect(dialog.textContent).toContain('Memproses…')
    await act(async () => { dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('puts a hidden tone badge above the title: red warning for danger, none by default, an icon when given', async () => {
    const badge = () => document.querySelector('[role="dialog"] .ny-modal-top > .ny-confirm-icon')
    await render(<ConfirmDialog title="Hapus konten?" confirmLabel="Hapus" tone="danger" onConfirm={() => {}} onCancel={() => {}}/>)
    expect(badge()?.getAttribute('data-tone')).toBe('danger')
    expect(badge()?.getAttribute('aria-hidden')).toBe('true')
    expect(badge()?.querySelector('svg')).not.toBeNull()
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()
    await render(<ConfirmDialog title="Hapus konten?" confirmLabel="Hapus" tone="danger" icon={false} onConfirm={() => {}} onCancel={() => {}}/>)
    expect(badge()).toBeNull()
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()
    await render(<ConfirmDialog title="Analisis ulang?" confirmLabel="Analisis ulang" onConfirm={() => {}} onCancel={() => {}}/>)
    expect(badge()).toBeNull()
    act(() => root!.unmount()); root = undefined; document.body.replaceChildren()
    await render(<ConfirmDialog title="Arsipkan?" confirmLabel="Arsipkan" icon={<svg data-testid="archive"/>} confirmIcon={<svg data-testid="go"/>} onConfirm={() => {}} onCancel={() => {}}/>)
    expect(badge()?.getAttribute('data-tone')).toBe('default')
    expect(badge()?.querySelector('[data-testid="archive"]')).not.toBeNull()
    expect(document.querySelector('.ny-confirm-actions .ny-btn--primary > [data-testid="go"]')).not.toBeNull()
  })
})
