import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

type Variant = 'default' | 'primary' | 'ghost' | 'warning' | 'danger'

/**
 * The one button of the redesign: 32px tall, 6px corners (the control scale, §3.7), 44px on phones.
 * `icon` goes before the label at 16px (CONTROL_ICON). `pressed` turns it into a toggle (aria-pressed).
 * Accepts every native button prop, and `ref` (React 19), so Radix triggers can wrap it with asChild.
 */
export function Button({ variant = 'default', icon, pressed, className, children, ref, type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  icon?: ReactNode
  pressed?: boolean
  ref?: Ref<HTMLButtonElement>
}) {
  return <button ref={ref} type={type} className={['ny-btn', variant !== 'default' && `ny-btn--${variant}`, className].filter(Boolean).join(' ')}
    aria-pressed={pressed} {...props}>
    {icon}{children}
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
