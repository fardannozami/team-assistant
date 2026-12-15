import type { InputHTMLAttributes, ReactNode, Ref } from 'react'

/**
 * Text input on the control scale (32px, 6px corners; 44px on phones). With `leading` (a 16px icon)
 * and/or `trailing` (a keycap, a hint) it renders inside a wrapper that positions them; the input
 * itself keeps the focus ring, the ref and every native prop.
 */
export function Input({ leading, trailing, className, wrapperClassName, ref, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  leading?: ReactNode
  trailing?: ReactNode
  wrapperClassName?: string
  ref?: Ref<HTMLInputElement>
}) {
  const input = <input ref={ref} className={['ny-input', className].filter(Boolean).join(' ')} {...props}/>
  if (!leading && !trailing) return input
  return <span className={['ny-input-wrap', wrapperClassName].filter(Boolean).join(' ')} data-leading={leading ? '' : undefined} data-trailing={trailing ? '' : undefined}>
    {leading && <span className="ny-input-leading">{leading}</span>}
    {input}
    {trailing && <span className="ny-input-trailing">{trailing}</span>}
  </span>
}
