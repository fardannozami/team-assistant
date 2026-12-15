import type { HTMLAttributes, ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'danger' | 'warning' | 'success' | 'info'

/**
 * A small status label: 20px tall, 4px corners, 11.5px text with tabular numbers, an optional 14px icon
 * (CARD_ICON) before the text. `tone` picks the soft background and text colour from the tokens;
 * `subtle` drops the background (text + icon only), for quiet counters such as an open checklist.
 */
export function Badge({ tone = 'neutral', subtle = false, icon, className, children, ...props }: HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone
  subtle?: boolean
  icon?: ReactNode
}) {
  return <span className={['ny-badge', className].filter(Boolean).join(' ')} data-tone={tone} data-subtle={subtle || undefined} {...props}>{icon}{children}</span>
}
