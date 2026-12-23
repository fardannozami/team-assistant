import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './button.tsx'
import { Dialog } from './dialog.tsx'
import { CONFIRM_ICON } from './icon.ts'

/**
 * Asks before an action that cannot be undone (G-26: replaces window.confirm with the same words).
 * A centred Dialog (Radix): Escape, the close button and a click outside cancel; focus starts on
 * "Batal", so Enter never confirms by accident. `tone="danger"` paints the confirm button solid red (hapus,
 * putuskan) and puts a red warning badge above the title. While `busy` the confirm button turns (Button
 * `loading`, same width, "Memproses…" for screen readers), "Batal" waits and closing is ignored; `error`
 * shows what went wrong.
 *
 * Layout: badge + close button on the first row (the title and description then use the full width below
 * it), the title, the description, then `children` (a quoted
 * title, what goes with it), and the buttons in a footer under a hairline. `icon` replaces the badge's icon
 * (CONFIRM_ICON size); `icon={false}` drops the badge. Without `icon`, only `danger` shows one.
 */
export function ConfirmDialog({ open = true, title, description, children, confirmLabel, confirmIcon, cancelLabel = 'Batal', tone = 'default', icon, busy = false, error, onConfirm, onCancel }: {
  open?: boolean
  title: ReactNode
  /** The question in one or two sentences; it is the dialog's accessible description. */
  description?: ReactNode
  /** Anything more (a quoted title, a note). */
  children?: ReactNode
  confirmLabel: string
  /** Icon before the confirm label (CONTROL_ICON); while `busy` the spinner takes its place. */
  confirmIcon?: ReactNode
  cancelLabel?: string
  tone?: 'default' | 'danger'
  icon?: ReactNode | false
  busy?: boolean
  error?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const glyph = icon ?? (tone === 'danger' ? <TriangleAlert {...CONFIRM_ICON}/> : false)
  return <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel() }} title={title} description={description}
    meta={glyph ? <span className="ny-confirm-icon" data-tone={tone} aria-hidden="true">{glyph}</span> : undefined}
    closeLabel={cancelLabel} className={glyph ? 'ny-confirm ny-confirm--badge' : 'ny-confirm'} dismissible={!busy}>
    <div className="ny-confirm-body">
      {children}
      {error && <p className="ny-confirm-error" role="alert">{error}</p>}
      <div className="ny-confirm-actions">
        <Button onClick={onCancel} disabled={busy} data-autofocus>{cancelLabel}</Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} icon={confirmIcon} onClick={onConfirm} loading={busy} loadingLabel="Memproses…">{confirmLabel}</Button>
      </div>
    </div>
  </Dialog>
}
