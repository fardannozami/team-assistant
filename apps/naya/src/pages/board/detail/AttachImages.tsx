import { ImagePlus, X } from 'lucide-react'
import { useRef } from 'react'
import { NAYA_IMAGE_MAX } from '@repo/shared/naya-images'
import { Button, CARD_ICON, CONTROL_ICON } from '../../../components/ny-ui/index.ts'
import { MediaImage } from '../../../image-attach.tsx'
import { IMAGE_TYPES, type ImageAttachments } from '../../../image-attachments.ts'

/**
 * Photos for a note, an answer or a comment: the same upload (`useImageAttachments`, POST /api/media,
 * paste into the text box) as the legacy ImageAttachField, with lucide icons instead of its glyphs. While a photo
 * uploads the button turns in place (its label stays, so the row does not move).
 */
export function AttachImages({ attachments, disabled }: { attachments: ImageAttachments; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const full = attachments.ids.length >= NAYA_IMAGE_MAX
  return <div className="ny-attach">
    <div className="ny-attach-row">
      <Button disabled={disabled || full} loading={attachments.busy} loadingLabel="Mengunggah…" onClick={() => input.current?.click()} icon={<ImagePlus {...CONTROL_ICON}/>}>
        Lampirkan gambar
      </Button>
      <span className="ny-hint">{full ? `Maksimal ${NAYA_IMAGE_MAX} gambar.` : 'atau tempel (Ctrl+V) screenshot di kotak teks'}</span>
      <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={(event) => { attachments.add([...(event.target.files ?? [])]); event.target.value = '' }}/>
    </div>
    {attachments.ids.length > 0 && <ul className="image-thumbs ny-attach-thumbs">{attachments.ids.map((id, index) => <li key={id}>
      <MediaImage id={id} alt={`Gambar ${index + 1}`}/>
      <button type="button" className="ny-attach-remove" aria-label={`Hapus gambar ${index + 1}`} onClick={() => attachments.remove(id)} disabled={disabled}><X {...CARD_ICON}/></button>
    </li>)}</ul>}
    {attachments.error && <p className="ny-form-error" role="alert">{attachments.error}</p>}
  </div>
}
