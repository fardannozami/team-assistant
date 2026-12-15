import type { ReactNode } from 'react'
import { Dialog, Skeleton } from '../components/ny-ui/index.ts'

// Page-level compositions of the redesign (NAYA_REDESIGN_RULES.md §4.9), built on the primitives in
// src/components/ny-ui (Radix + lucide-react). Styles: src/styles/ny-ui.css and ny-primitives.css.

/**
 * Centred form dialog (Radix Dialog underneath): focus starts at `[data-autofocus]` (else the close
 * button), Tab stays inside, Escape closes, focus returns to what had it before. A click outside
 * closes only while `dismissible` (a half-written form keeps it open, G-46).
 */
export function Modal({ title, eyebrow, onClose, closeLabel = 'Tutup', size = 'md', dismissible = true, children }: {
  title: ReactNode
  eyebrow?: string
  onClose: () => void
  closeLabel?: string
  size?: 'md' | 'lg'
  dismissible?: boolean
  children: ReactNode
}) {
  return <Dialog onOpenChange={(open) => { if (!open) onClose() }} title={title} eyebrow={eyebrow} closeLabel={closeLabel} size={size} dismissible={dismissible}>{children}</Dialog>
}

/** A whole-area state: loading failed, nothing there yet, not available. */
export function StatePanel({ title, tone = 'neutral', alert = false, action, children }: { title: string; tone?: 'neutral' | 'warning' | 'danger'; alert?: boolean; action?: ReactNode; children?: ReactNode }) {
  return <section className="ny-state" data-tone={tone} role={alert ? 'alert' : undefined}>
    <h2 className="ny-state-title">{title}</h2>
    {children && <p className="ny-state-text">{children}</p>}
    {action && <div className="ny-state-actions">{action}</div>}
  </section>
}

/** Placeholder card while a board loads, shaped like a real card (hidden from screen readers). */
export function SkeletonCard() {
  return <span className="ny-skeleton-card" aria-hidden="true">
    <Skeleton width="85%" height={12}/>
    <Skeleton width="55%" height={12}/>
    <span className="ny-skeleton-foot"><Skeleton width="36px" height={14}/><span className="ny-skeleton-dot"/></span>
  </span>
}
