// When a Dialog or Popover closes, focus goes back to the control that opened it. That is right for the
// keyboard, but it must not light up that control's Tooltip (which opens on focus): the person did not
// Tab onto it, they just closed something (G-59). Dialog and Popover call `markFocusRestore()` as they
// give focus back; Tooltip refuses to open from focus for a short moment afterwards.

/** Long enough to cover the focus that follows a close, short enough not to hide a real hover. */
export const FOCUS_RESTORE_MS = 400

let quietUntil = 0

export function markFocusRestore(now = performance.now()): void {
  quietUntil = now + FOCUS_RESTORE_MS
}

export function isRestoringFocus(now = performance.now()): boolean {
  return now < quietUntil
}

/** Focus an element without scrolling, if it is still on the page. */
export function focusBack(element: HTMLElement | null | undefined): boolean {
  if (!element?.isConnected) return false
  element.focus({ preventScroll: true })
  return true
}
