import { useState } from 'react'
import type { VideoSettings } from './video-model.ts'

export type SettingsResult = { ok: true; data: VideoSettings } | { ok: false; message: string }
export type SettingsNotice = { ok: boolean; text: string }

/**
 * The save cycle the three settings panels share (Suara, WordPress, Instagram/Facebook): one request at a
 * time, the new settings handed up on success, and a short message either way.
 */
export function useSettingsSave(onSaved: (settings: VideoSettings) => void) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<SettingsNotice>()
  const run = async (request: Promise<SettingsResult>, done: string) => {
    setBusy(true)
    setMessage(undefined)
    const result = await request
    setBusy(false)
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return false }
    onSaved(result.data)
    setMessage({ ok: true, text: done })
    return true
  }
  return { busy, message, setMessage, run }
}
