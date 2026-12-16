import type { SettingsNotice } from './settings-save.ts'

/** The outcome of a settings change: a quiet status on success, an alert on failure. */
export function SettingsMessage({ message }: { message?: SettingsNotice }) {
  if (!message) return null
  return <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>
}
