// @vitest-environment happy-dom
import { Check } from 'lucide-react'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from './button.tsx'
import { ConfirmDialog } from './confirm-dialog.tsx'
import { CONTROL_ICON } from './icon.ts'
import { Select } from './select.tsx'
import { SAVING_LABEL, SelectField } from './select-field.tsx'
import { Skeleton } from './skeleton.tsx'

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

/** A promise the test settles itself (a request still on its way). */
function deferred() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

/** Picks an option of a Radix Select with the keyboard, as a person would: Enter opens, Enter on the option picks. */
async function choose(trigger: HTMLElement, label: string) {
  await act(async () => { trigger.focus(); trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) => node.textContent?.includes(label))
  expect(option, label).toBeDefined()
  await act(async () => { option!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
}

const OPTIONS = [{ value: 'ayu', label: 'Ayu Lestari' }, { value: 'bagas', label: 'Bagas Nugroho' }]

describe('Button loading', () => {
  it('is disabled and aria-busy, and its spinner takes the place of the icon while the label stays', async () => {
    const onClick = vi.fn()
    const host = await render(<Button variant="primary" icon={<Check {...CONTROL_ICON}/>} loading loadingLabel="Menyimpan…" onClick={onClick}>Selesai</Button>)
    const button = host.querySelector('button')!
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.getAttribute('data-loading')).toBe('icon')
    // One svg, first, and it is the spinner (the 16px of the icon it replaces): the width cannot change.
    const icons = button.querySelectorAll(':scope > svg')
    expect(icons).toHaveLength(1)
    expect(icons[0]!.classList.contains('ny-spinner')).toBe(true)
    expect(button.firstElementChild).toBe(icons[0])
    expect(icons[0]!.getAttribute('width')).toBe('16')
    expect(icons[0]!.getAttribute('aria-hidden')).toBe('true')
    // The words on screen do not change; "Menyimpan…" is for screen readers only.
    expect(button.querySelector('.ny-sr-only')?.textContent).toBe('Menyimpan…')
    expect(button.textContent).toBe('SelesaiMenyimpan…')
    await act(async () => { button.click() })
    expect(onClick).not.toHaveBeenCalled()
  })

  it('without an icon keeps its label (for the width and the name) and centres the spinner over it', async () => {
    const host = await render(<Button variant="danger" loading>Hapus permanen</Button>)
    const button = host.querySelector('button')!
    expect(button.getAttribute('data-loading')).toBe('overlay')
    expect(button.textContent).toBe('Hapus permanen')
    // Never a first svg of the button (that would switch on the icon padding); the overlay is aria-hidden.
    expect(button.querySelector(':scope > svg')).toBeNull()
    const overlay = button.querySelector('.ny-btn-overlay')!
    expect(overlay.getAttribute('aria-hidden')).toBe('true')
    expect(overlay.querySelector('svg.ny-spinner')).not.toBeNull()
  })

  it('shows nothing extra when idle: no aria-busy, the icon, a working click', async () => {
    const onClick = vi.fn()
    const host = await render(<Button icon={<Check {...CONTROL_ICON}/>} onClick={onClick}>Selesai</Button>)
    const button = host.querySelector('button')!
    expect(button.hasAttribute('aria-busy')).toBe(false)
    expect(button.hasAttribute('data-loading')).toBe(false)
    expect(button.querySelector('.ny-spinner, .ny-btn-overlay, .ny-sr-only')).toBeNull()
    expect(button.querySelector('svg')?.classList.contains('lucide-check')).toBe(true)
    await act(async () => { button.click() })
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('sends once however often it is clicked while its request runs, and is usable again after', async () => {
    const request = deferred()
    const send = vi.fn(() => request.promise)
    function Harness() {
      const [busy, setBusy] = useState(false)
      return <Button variant="primary" loading={busy} onClick={async () => { setBusy(true); await send(); setBusy(false) }}>Kirim</Button>
    }
    const host = await render(<Harness/>)
    const button = host.querySelector('button')!
    await act(async () => { button.click() })
    await act(async () => { button.click(); button.click() })
    expect(send).toHaveBeenCalledTimes(1)
    expect(button.getAttribute('aria-busy')).toBe('true')
    await act(async () => { request.resolve() })
    expect(button.hasAttribute('aria-busy')).toBe(false)
    expect(button.disabled).toBe(false)
    await act(async () => { button.click() })
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('Select pending and SelectField', () => {
  it('Select `pending`: locked, aria-busy, a spinner where the chevron was', async () => {
    const host = await render(<Select label="PIC item" value="ayu" onValueChange={() => {}} options={OPTIONS} pending/>)
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    expect(trigger.hasAttribute('data-pending')).toBe(true)
    expect(trigger.disabled).toBe(true)
    expect(trigger.querySelector('.ny-select-chevron .ny-spinner')).not.toBeNull()
    expect(trigger.querySelector('.lucide-chevron-down')).toBeNull()
    expect(trigger.textContent).toContain('Ayu Lestari')
  })

  it('SelectField shows the new choice and "Menyimpan…" until the save settles, then follows its value again', async () => {
    const request = deferred()
    const saved = vi.fn((value: string) => { void value; return request.promise })
    function Harness() {
      const [value, setValue] = useState('ayu')
      return <SelectField label="PIC item" value={value} options={OPTIONS} onValueChange={async (next) => { await saved(next); setValue(next) }}/>
    }
    const host = await render(<Harness/>)
    const field = host.querySelector('.ny-field')!
    const status = field.querySelector('.ny-field-status')!
    expect(status.getAttribute('role')).toBe('status')
    expect(status.textContent).toBe('')
    await choose(field.querySelector('[role="combobox"]')!, 'Bagas Nugroho')
    expect(saved).toHaveBeenCalledWith('bagas')
    const trigger = field.querySelector('[role="combobox"]')!
    expect(trigger.textContent).toContain('Bagas Nugroho') // shown at once
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    expect(field.hasAttribute('data-pending')).toBe(true)
    expect(status.textContent).toBe(SAVING_LABEL)
    await act(async () => { request.resolve() })
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
    expect(status.textContent).toBe('')
    expect(trigger.textContent).toContain('Bagas Nugroho') // the saved value
  })

  it('SelectField goes back to the old value when saving fails', async () => {
    const request = deferred()
    const host = await render(<SelectField label="Ganti PIC" value="ayu" options={OPTIONS} onValueChange={() => request.promise}/>)
    const trigger = host.querySelector('[role="combobox"]')!
    await choose(trigger as HTMLElement, 'Bagas Nugroho')
    expect(trigger.textContent).toContain('Bagas Nugroho')
    await act(async () => { request.reject(new Error('403')); await request.promise.catch(() => {}) })
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
    expect(trigger.textContent).toContain('Ayu Lestari')
  })

  it('SelectField with a plain handler changes at once, without a pending state; `status` is a quiet note', async () => {
    const onValueChange = vi.fn()
    const host = await render(<SelectField label="Repo GitHub" value="ayu" options={OPTIONS} onValueChange={onValueChange} status="Memuat daftar repo…"/>)
    expect(host.querySelector('.ny-field-status')?.textContent).toBe('Memuat daftar repo…')
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    expect(trigger.disabled).toBe(false) // a note, not a lock
    await choose(trigger, 'Bagas Nugroho')
    expect(onValueChange).toHaveBeenCalledWith('bagas')
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
  })
})

describe('ConfirmDialog loading', () => {
  it('turns its confirm button (same label, "Memproses…" for screen readers) and holds Batal while busy', async () => {
    const onConfirm = vi.fn()
    await render(<ConfirmDialog title="Arsipkan kartu yang sedang direview?" confirmLabel="Arsipkan" busy onConfirm={onConfirm} onCancel={() => {}}/>)
    const [cancel, confirm] = [...document.querySelectorAll<HTMLButtonElement>('.ny-confirm-actions button')]
    expect(cancel!.disabled).toBe(true)
    expect(cancel!.hasAttribute('aria-busy')).toBe(false)
    expect(confirm!.getAttribute('aria-busy')).toBe('true')
    expect(confirm!.getAttribute('data-loading')).toBe('overlay')
    expect(confirm!.textContent).toBe('ArsipkanMemproses…')
    await act(async () => { confirm!.click() })
    expect(onConfirm).not.toHaveBeenCalled()
  })
})

describe('Skeleton', () => {
  it('is hidden from screen readers; a control-shaped one leaves its height to the control scale', async () => {
    const host = await render(<><Skeleton width="60%"/><Skeleton shape="control" width="88px"/><Skeleton shape="circle" width="28px" height={28}/></>)
    const [bar, control, circle] = [...host.querySelectorAll<HTMLElement>('.ny-skeleton')]
    expect([bar, control, circle].every((node) => node!.getAttribute('aria-hidden') === 'true')).toBe(true)
    expect(bar!.style.height).toBe('12px')
    expect(control!.getAttribute('data-shape')).toBe('control')
    expect(control!.style.height).toBe('') // 32px, 44px on phones (ny-primitives.css)
    expect(circle!.getAttribute('data-shape')).toBe('circle')
  })
})
