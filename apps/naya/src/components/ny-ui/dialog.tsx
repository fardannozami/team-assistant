import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { IconButton } from './button.tsx'
import { focusBack, markFocusRestore } from './focus-restore.ts'
import { CONTROL_ICON } from './icon.ts'

/**
 * Modal dialog on Radix: focus trap, Escape, aria-modal, scroll lock, and focus back to what had it
 * before. `variant="center"` is the centred form dialog; `variant="sheet"` is the right slide-over
 * (Fase 3 TaskDetailDrawer). Rendered while `open`; `onOpenChange(false)` asks to close.
 * `dismissible={false}` keeps a click outside from closing it (a half-written form); Escape and the
 * close button still close. Focus starts at `[data-autofocus]` inside, else the close button.
 *
 * Radix only returns focus to a Dialog.Trigger, and these dialogs are opened by state, so the wrapper
 * does it: to the element that had focus when it opened, or to `returnFocus()` (a card that may have
 * been re-rendered since). Closing hands focus back without lighting the Tooltip of that control (G-59).
 *
 * Header: `eyebrow` (a breadcrumb, say) and `meta` (badges) above the title, `actions` before the close
 * button. On a sheet the header stays put while the body scrolls.
 *
 * `portal={false}` renders the overlay and panel where the Dialog sits instead of at the end of <body>.
 * Behaviour is the same (Radix still traps focus, handles Escape and locks scroll; the overlay and panel are
 * `position: fixed`), but the markup is also produced by a static render (`renderToStaticMarkup`), which a
 * portal never is. Kantor needs that (its OfficeDetail is checked by static-render tests). Default: portal.
 */
export function Dialog({ open = true, onOpenChange, title, eyebrow, meta, actions, description, closeLabel = 'Tutup', closeClassName, variant = 'center', size = 'md', dismissible = true, portal = true, returnFocus, className, children }: {
  open?: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  eyebrow?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  description?: ReactNode
  closeLabel?: string
  /** Extra class on the close button, next to `.ny-modal-close` (Kantor keeps its `.office-close` hook). */
  closeClassName?: string
  variant?: 'center' | 'sheet'
  size?: 'md' | 'lg'
  dismissible?: boolean
  /** Render at the end of <body> (default) or in place (`false`, also renders in a static render). */
  portal?: boolean
  /** Where focus goes on close; default is the element focused when the dialog opened. */
  returnFocus?: () => HTMLElement | null | undefined
  className?: string
  children: ReactNode
}) {
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  const layer = <>
    <DialogPrimitive.Overlay className="ny-dialog-overlay" data-variant={variant}/>
    <DialogPrimitive.Content className={['ny-modal', `ny-modal--${size}`, className].filter(Boolean).join(' ')} data-variant={variant} aria-modal="true"
      // Without a description, say so explicitly (Radix otherwise points aria-describedby at nothing).
      {...(description ? {} : { 'aria-describedby': undefined })}
      onOpenAutoFocus={(event) => {
        const content = event.currentTarget as HTMLElement | null
        const target = content?.querySelector<HTMLElement>('[data-autofocus]') ?? content?.querySelector<HTMLElement>('.ny-modal-close')
        if (target) { event.preventDefault(); target.focus() }
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault()
        markFocusRestore()
        if (!focusBack(returnFocus?.())) focusBack(opener instanceof HTMLElement && opener !== document.body ? opener : null)
      }}
      onPointerDownOutside={(event) => { if (!dismissible) event.preventDefault() }}
      onInteractOutside={(event) => { if (!dismissible) event.preventDefault() }}>
      <div className="ny-modal-head">
        <div className="ny-modal-heading">
          {(eyebrow || meta) && <div className="ny-modal-top">{eyebrow && <p className="ny-modal-eyebrow">{eyebrow}</p>}{meta}</div>}
          <DialogPrimitive.Title className="ny-modal-title">{title}</DialogPrimitive.Title>
          {description && <DialogPrimitive.Description className="ny-modal-description">{description}</DialogPrimitive.Description>}
        </div>
        <div className="ny-modal-actions">
          {actions}
          <DialogPrimitive.Close asChild>
            <IconButton label={closeLabel} className={closeClassName ? `ny-modal-close ${closeClassName}` : 'ny-modal-close'}><X {...CONTROL_ICON}/></IconButton>
          </DialogPrimitive.Close>
        </div>
      </div>
      <div className="ny-modal-body">{children}</div>
    </DialogPrimitive.Content>
  </>
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    {portal ? <DialogPrimitive.Portal>{layer}</DialogPrimitive.Portal> : layer}
  </DialogPrimitive.Root>
}
