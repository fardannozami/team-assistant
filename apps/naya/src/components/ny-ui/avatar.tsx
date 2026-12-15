import type { HTMLAttributes } from 'react'
import type { AvatarTone } from './avatar-tone.ts'

/**
 * Initials avatar (round; rounded square for a group). `size="xs"` is the card size (22x22, 10.5px semibold); `sm` 28px; `md` 32px.
 * The colour pair comes from `tone` (see avatarTone / TEAM_TONE). No ring, no outline: it is not
 * interactive, so it never shows a focus state of its own.
 */
export function Avatar({ initials, tone, size = 'xs', shape = 'circle', className, ...props }: HTMLAttributes<HTMLSpanElement> & {
  initials: string
  tone: AvatarTone
  size?: 'xs' | 'sm' | 'md'
  /** `square` (rounded) marks a group, e.g. a whole team, so it never reads as one person. */
  shape?: 'circle' | 'square'
}) {
  return <span className={['ny-ui-avatar', className].filter(Boolean).join(' ')} data-tone={tone} data-size={size} data-shape={shape === 'square' ? 'square' : undefined} {...props}>{initials}</span>
}
