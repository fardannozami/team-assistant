import { useEffect, useRef, useState } from 'react'
import { NAYA_IMAGE_MAX } from '@repo/shared/naya-images'
import { apiFetch } from './api.ts'
import { IMAGE_TYPES, type ImageAttachments } from './image-attachments.ts'

// Thumbnails of attached photos, and the field that attaches them (see image-attachments.ts).

/** The attach button and the thumbnails of what is attached. */
export function ImageAttachField({ attachments, disabled }: { attachments: ImageAttachments; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const full = attachments.ids.length >= NAYA_IMAGE_MAX
  return <div className="image-attach">
    <div className="image-attach-row">
      <button type="button" className="chip chip-button" disabled={disabled || attachments.busy || full} onClick={() => input.current?.click()}>
        {attachments.busy ? 'Mengunggah…' : '🖼 Lampirkan gambar'}
      </button>
      <small className="muted">{full ? `Maksimal ${NAYA_IMAGE_MAX} gambar.` : 'atau tempel (Ctrl+V) screenshot di kotak teks'}</small>
      <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={(event) => { attachments.add([...(event.target.files ?? [])]); event.target.value = '' }}/>
    </div>
    {attachments.ids.length > 0 && <ul className="image-thumbs">{attachments.ids.map((id, index) => <li key={id}>
      <MediaImage id={id} alt={`Gambar ${index + 1}`}/>
      <button type="button" className="image-remove" aria-label={`Hapus gambar ${index + 1}`} onClick={() => attachments.remove(id)} disabled={disabled}>✕</button>
    </li>)}</ul>}
    {attachments.error && <p className="form-error" role="alert">{attachments.error}</p>}
  </div>
}

/** An image from the media store; it needs the sign-in header, so it is fetched as a blob. */
export function MediaImage({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState<string>()
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let objectUrl: string | undefined
    let cancelled = false
    void apiFetch(`/api/media/${encodeURIComponent(id)}`).then(async (response) => {
      if (cancelled) return
      if (!response.ok) { setMissing(true); return }
      objectUrl = URL.createObjectURL(await response.blob())
      if (cancelled) URL.revokeObjectURL(objectUrl)
      else setUrl(objectUrl)
    }).catch(() => setMissing(true))
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id])
  if (missing) return <span className="image-missing">{alt} tidak tersedia</span>
  return url ? <a href={url} target="_blank" rel="noopener" className="job-shot"><img src={url} alt={alt}/></a> : <span className="image-loading" aria-label={`Memuat ${alt}`}/>
}

/** The images a text names, as thumbnails. */
export function MediaGallery({ ids }: { ids: string[] }) {
  if (!ids.length) return null
  return <ul className="image-thumbs" aria-label="Gambar terlampir">{ids.map((id, index) => <li key={id}><MediaImage id={id} alt={`Gambar ${index + 1}`}/></li>)}</ul>
}
