import { useId, useState, type FormEvent } from 'react'
import { withImageMarkers } from '@repo/shared/naya-images'
import { apiPost } from '../../access.ts'
import { NEXT_LABEL } from '../../format.ts'
import { usePeople } from '../../people.ts'
import { useImageAttachments } from '../../image-attachments.ts'
import { Info, LoaderCircle, Send } from 'lucide-react'
import { Button, CONTROL_ICON, Select } from '../../components/ny-ui/index.ts'
import { Modal } from '../../design/ny-ui.tsx'
import type { KanbanBoard } from '../../types.ts'
import { BrandPicker } from './BrandPicker.tsx'
import { AttachImages } from './detail/AttachImages.tsx'
import { PicPicker } from './detail/PicPicker.tsx'

/** Radix Select values cannot be '': "Otomatis" travels as this word and means "leave it to the suggestion". */
const NEXT_AUTO = 'auto'

/**
 * "+ Instruksi Baru" (§4.8): the same request as InstructionDialog (`POST /api/tasks` with
 * `{ title, body, pic, next?, board?, brandId? }`), in the redesign's modal. The legacy dialog stays
 * for the Kantor overlay (G-01). Every picker is a Radix Select (Brand, Board, PIC, Setelah review) and
 * images attach with the lucide AttachImages; the legacy BrandSelect, PicSelect and ImageAttachField stay
 * only in the legacy dialog (G-61, G-87).
 */
export function InstructionModal({ boards, onClose, onCreated }: { boards: KanbanBoard[]; onClose: () => void; onCreated: () => void }) {
  const ids = useId()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [board, setBoard] = useState(boards.find((item) => item.current)?.slug ?? '')
  const people = usePeople()
  // "auto": the most available sales/PM member reviews it when the AI is done.
  const [pic, setPic] = useState<string>('auto')
  // Where it goes after review; '' leaves it to the suggestion (by agent and title).
  const [next, setNext] = useState<'' | keyof typeof NEXT_LABEL>('')
  const [brandId, setBrandId] = useState('auto')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [titleError, setTitleError] = useState(false)
  const attachments = useImageAttachments()
  const dirty = Boolean(title.trim() || body.trim() || attachments.ids.length)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) { setTitleError(true); document.getElementById(`${ids}-name`)?.focus(); return }
    setError(undefined)
    setBusy(true)
    const result = await apiPost<{ id: string }>('/api/tasks', { title, body: withImageMarkers(body, attachments.ids), pic, ...(next ? { next } : {}), ...(board ? { board } : {}), ...(brandId && brandId !== 'auto' ? { brandId } : {}) })
    setBusy(false)
    if (!result.ok) { setError(result.message); return }
    onCreated()
    onClose()
  }
  return <Modal eyebrow="Instruksi ke Naya" title="Apa yang perlu dikerjakan tim AI?" onClose={onClose} closeLabel="Tutup instruksi" dismissible={!dirty && !busy}>
    <form className="ny-form ny-instruction" onSubmit={submit} noValidate>
      <div className="ny-field">
        <div className="ny-label-row">
          <label className="ny-label" htmlFor={`${ids}-name`}>Judul <span className="ny-required">(wajib)</span></label>
          <span className="ny-hint ny-count" aria-hidden="true">{title.length}/200</span>
        </div>
        <input id={`${ids}-name`} className="ny-input" type="text" value={title} onChange={(event) => { setTitle(event.target.value); if (titleError) setTitleError(false) }} maxLength={200} placeholder="mis. Carikan 20 prospek FMCG Jakarta" required aria-invalid={titleError || undefined} aria-describedby={titleError ? `${ids}-name-error` : undefined} data-autofocus=""/>
        {titleError && <p id={`${ids}-name-error`} className="ny-field-error" role="alert">Judul wajib diisi.</p>}
      </div>
      <div className="ny-field">
        <label className="ny-label" htmlFor={`${ids}-body`}>Detail <span className="ny-hint-inline">(opsional)</span></label>
        <textarea id={`${ids}-body`} className="ny-textarea" value={body} onChange={(event) => setBody(event.target.value)} onPaste={attachments.onPaste} maxLength={3600} placeholder="Target, kriteria, format hasil, tenggat…" rows={5}/>
        <AttachImages attachments={attachments} disabled={busy}/>
      </div>
      <div className="ny-form-grid">
        <BrandPicker value={brandId} onChange={setBrandId}/>
        {boards.length > 1 && <div className="ny-field">
          <span className="ny-label">Board</span>
          <Select className="ny-field-select" label="Board" value={board} onValueChange={setBoard} options={boards.map((item) => ({ value: item.slug, label: item.name, textValue: item.name }))}/>
        </div>}
        <PicPicker label="PIC (yang mereview hasilnya)" value={pic === 'auto' ? null : pic} people={people} autoPool="review" teams onChange={(value) => setPic(value ?? 'auto')}/>
        <div className="ny-field">
          <span className="ny-label">Setelah review</span>
          <Select className="ny-field-select" label="Setelah review" value={next || NEXT_AUTO} onValueChange={(value) => setNext(value === NEXT_AUTO ? '' : value as typeof next)}
            options={[{ value: NEXT_AUTO, label: 'Otomatis (disarankan dari agent dan judul)' }, ...(['development', 'design', 'none'] as const).map((step) => ({ value: step, label: NEXT_LABEL[step] }))]}/>
        </div>
      </div>
      <div className="ny-note">
        <Info {...CONTROL_ICON} aria-hidden="true"/>
        <p>Tugas masuk ke kolom Triase; AI memutuskan sendiri apakah dikerjakan langsung atau dipecah menjadi subtugas. Setelah AI selesai, PIC (satu orang, semua Designer/Developer, atau Sales/PM yang paling tersedia) menerima WhatsApp dan mereview tiap item di Tugas Saya. Dari sana kartu bisa dilanjutkan ke Designer atau Developer.</p>
      </div>
      <div className="ny-instruction-foot">
        {error && <p className="ny-form-error" role="alert">{error}</p>}
        <div className="ny-form-actions">
          <Button onClick={onClose}>Batal</Button>
          <Button type="submit" variant="primary" icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Send {...CONTROL_ICON}/>} disabled={busy || attachments.busy}>{busy ? 'Mengirim…' : 'Kirim ke Naya'}</Button>
        </div>
      </div>
    </form>
  </Modal>
}
