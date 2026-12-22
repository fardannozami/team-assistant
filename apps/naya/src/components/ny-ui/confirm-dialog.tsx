import type { ReactNode } from 'react'
import { Button } from './button.tsx'
import { Dialog } from './dialog.tsx'

/**
 * Asks before an action that cannot be undone (G-26: replaces window.confirm with the same words).
 * A centred Dialog (Radix): Escape, the close button and a click outside cancel; focus starts on
 * "Batal", so Enter never confirms by accident. `tone="danger"` paints the confirm button red (hapus,
 * putuskan). While `busy` the confirm button turns (Button `loading`, same width, "Memproses…" for screen
 * readers), "Batal" waits and closing is ignored; `error` shows what went wrong.
 */
export function ConfirmDialog({ open = true, title, description, children, confirmLabel, cancelLabel = 'Batal', tone = 'default', busy = false, error, onConfirm, onCancel }: {
  open?: boolean
  title: ReactNode
  /** The question in one or two sentences; it is the dialog's accessible description. */
  description?: ReactNode
  /** Anything more (a quoted title, a note). */
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
  busy?: boolean
  error?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel() }} title={title} description={description}
    closeLabel={cancelLabel} className="ny-confirm" dismissible={!busy}>
    <div className="ny-confirm-body">
      {children}
      {error && <p className="ny-confirm-error" role="alert">{error}</p>}
      <div className="ny-confirm-actions">
        <Button onClick={onCancel} disabled={busy} data-autofocus>{cancelLabel}</Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={busy} loadingLabel="Memproses…">{confirmLabel}</Button>
      </div>
    </div>
  </Dialog>
}
