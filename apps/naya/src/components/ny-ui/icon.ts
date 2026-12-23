// Icon scale for the redesign (NAYA_REDESIGN_RULES.md §3.7): lucide-react only, never Unicode glyphs
// or emoji. 14px inside cards and badges, 16px in buttons and the toolbar, one stroke weight.

import type { LucideProps } from 'lucide-react'

export const ICON_STROKE = 1.75

/** Props for an icon inside a card, badge or chip. */
export const CARD_ICON: LucideProps = { size: 14, strokeWidth: ICON_STROKE, 'aria-hidden': true, focusable: false }

/** Props for an icon inside a button, input or the toolbar. */
export const CONTROL_ICON: LucideProps = { size: 16, strokeWidth: ICON_STROKE, 'aria-hidden': true, focusable: false }

/** Props for the icon in a ConfirmDialog's tone badge (40px circle). */
export const CONFIRM_ICON: LucideProps = { size: 20, strokeWidth: ICON_STROKE, 'aria-hidden': true, focusable: false }
