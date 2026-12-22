import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Spinner } from './spinner.tsx'

type Variant = 'default' | 'primary' | 'ghost' | 'warning' | 'danger'

/**
 * The one button of the redesign: 32px tall, 6px corners (the control scale, §3.7), 44px on phones.
 * `icon` goes before the label at 16px (CONTROL_ICON). `pressed` turns it into a toggle (aria-pressed).
 * Accepts every native button prop, and `ref` (React 19), so Radix triggers can wrap it with asChild.
 *
 * `loading`: the request this button started is running. The button is disabled (no second click) and
 * `aria-busy`, and keeps its exact size: with an `icon` the spinner takes the icon's place and the label stays;
 * without one the label is kept (invisible, still its accessible name) to hold the width and the spinner sits
 * in the middle. The spinner is `currentColor`, so it follows the variant in Light and Dark. Its siblings may
 * be disabled too; only this one turns, so the person sees which action is running. `loadingLabel` (e.g.
 * "Menyimpan…") is added for screen readers only: on screen the label never changes, so nothing moves.
 */
export function Button({ variant = 'default', icon, pressed, loading = false, loadingLabel, className, children, ref, type = 'button', disabled, onClick, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  icon?: ReactNode
  pressed?: boolean
  loading?: boolean
  loadingLabel?: string
  ref?: Ref<HTMLButtonElement>
}) {
  return <button ref={ref} type={type} className={['ny-btn', variant !== 'default' && `ny-btn--${variant}`, className].filter(Boolean).join(' ')}
    aria-pressed={pressed} aria-busy={loading || undefined} data-loading={loading ? (icon ? 'icon' : 'overlay') : undefined}
    disabled={disabled || loading} onClick={loading ? undefined : onClick} {...props}>
    {loading && icon ? <Spinner className="ny-btn-spinner"/> : icon}
    {children}
    {/* Wrapped, so it is never the button's first svg (that would change the icon padding). */}
    {loading && !icon && <span className="ny-btn-overlay" aria-hidden="true"><Spinner className="ny-btn-spinner"/></span>}
    {loading && loadingLabel && <span className="ny-sr-only">{loadingLabel}</span>}
  </button>
}

/**
 * A square icon-only button (32x32, 44x44 on phones). `label` is required: it is the accessible name,
 * since the icon itself is aria-hidden. Wrap it in <Tooltip> to show the label on hover and focus.
 */
export function IconButton({ label, variant = 'ghost', className, children, ref, type = 'button', ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  label: string
  /** `outline` matches the bordered controls of a toolbar row; `ghost` is borderless (headers, dialogs). */
  variant?: 'ghost' | 'outline'
  ref?: Ref<HTMLButtonElement>
}) {
  return <button ref={ref} type={type} className={['ny-icon-btn', variant === 'outline' && 'ny-icon-btn--outline', className].filter(Boolean).join(' ')} aria-label={label} {...props}>{children}</button>
}
