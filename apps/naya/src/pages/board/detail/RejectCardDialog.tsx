import { useId, useState, type FormEvent } from 'react'
import { withImageMarkers } from '@repo/shared/naya-images'
import { Button, Dialog } from '../../../components/ny-ui/index.ts'
import { useImageAttachments } from '../../../image-attachments.ts'
import { AttachImages } from './AttachImages.tsx'
import type { Mutate } from './detail-types.ts'
import { REJECT_DONE } from './detail-model.ts'

/**
 * "Tolak Kartu" (§4.6): stops the whole card, and the reason is required (`POST …/reject` with a note, 400
 * without). It is a confirmation dialog over the drawer: a click outside does not close it once something
 * is typed; Escape, "Batal" and the close button do. Opening it again after a refusal keeps nothing.
 */
export function RejectCardDialog({ mutate, onClose, onRejected, returnFocus }: { mutate: Mutate; onClose: () => void; onRejected: (message: string) => void; returnFocus: () => HTMLElement | null | undefined }) {
  const ids = useId()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const images = useImageAttachments()
  const dirty = Boolean(note.trim() || images.ids.length)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!note.trim()) { setError('Alasan penolakan wajib diisi.'); return }
    setBusy(true)
    setError(undefined)
    const result = await mutate('reject', { note: withImageMarkers(note, images.ids) })
    setBusy(false)
    if (!result.ok) { setError(result.message); return }
    onRejected(REJECT_DONE)
    onClose()
  }
  return <Dialog onOpenChange={(open) => { if (!open) onClose() }} title="Tolak seluruh kartu?" description="Kartu berhenti di sini dan agent menerima alasan Anda sebagai arahan."
    closeLabel="Tutup" dismissible={!dirty && !busy} returnFocus={returnFocus}>
    <form className="ny-form" onSubmit={submit} noValidate>
      <div className="ny-field">
        <label className="ny-label" htmlFor={`${ids}-note`}>Alasan penolakan <span className="ny-required">(wajib)</span></label>
        <textarea id={`${ids}-note`} className="ny-textarea" value={note} onChange={(event) => { setNote(event.target.value); if (error) setError(undefined) }} onPaste={images.onPaste}
          maxLength={3600} rows={4} aria-invalid={error ? true : undefined} aria-describedby={error ? `${ids}-error` : undefined} data-autofocus=""/>
      </div>
      <AttachImages attachments={images} disabled={busy}/>
      {error && <p id={`${ids}-error`} className="ny-form-error" role="alert">{error}</p>}
      <div className="ny-form-actions">
        <Button onClick={onClose}>Batal</Button>
        <Button type="submit" variant="danger" disabled={busy || images.busy}>{busy ? 'Menolak…' : 'Tolak'}</Button>
      </div>
    </form>
  </Dialog>
}
