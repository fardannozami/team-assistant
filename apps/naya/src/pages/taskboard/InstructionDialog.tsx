import { useState, type FormEvent } from 'react'
import { withImageMarkers } from '@repo/shared/naya-images'
import { apiPost } from '../../access.ts'
import { NEXT_LABEL } from '../../format.ts'
import { PicSelect } from '../../checklist.tsx'
import { usePeople } from '../../people.ts'
import { ImageAttachField } from '../../image-attach.tsx'
import { useImageAttachments } from '../../image-attachments.ts'
import { Dialog } from '../../ui.tsx'
import { BrandSelect } from '../brands/BrandSelect.tsx'

/** "Instruksi ke Naya": a new task for the AI team, parked in triage for the lead agent. */
export function InstructionDialog({ boards, onClose, onCreated }: { boards: { slug: string; name: string; current: boolean }[]; onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [board, setBoard] = useState(boards.find((item) => item.current)?.slug ?? '')
  const people = usePeople()
  // "auto": the most available sales/PM member reviews it when the AI is done.
  const [pic, setPic] = useState<string>('auto')
  // Where it goes after review; '' leaves it to the suggestion (by agent and title).
  const [next, setNext] = useState<'' | keyof typeof NEXT_LABEL>('')
  // The brand the work is for ('' none); starts on the default brand.
  const [brandId, setBrandId] = useState('auto')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  // Photos for the agent (a reference design, a screenshot of the problem); it sees them with the task.
  const attachments = useImageAttachments()
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) { setError('Judul wajib diisi.'); return }
    setBusy(true)
    const result = await apiPost<{ id: string }>('/api/tasks', { title, body: withImageMarkers(body, attachments.ids), pic, ...(next ? { next } : {}), ...(board ? { board } : {}), ...(brandId && brandId !== 'auto' ? { brandId } : {}) })
    setBusy(false)
    if (!result.ok) { setError(result.message); return }
    onCreated()
    onClose()
  }
  return <Dialog labelledBy="instruction-title" onClose={onClose} closeLabel="Tutup instruksi" className="task-detail">
    <p className="eyebrow">INSTRUKSI KE NAYA</p>
    <h2 id="instruction-title">Apa yang perlu dikerjakan tim AI?</h2>
    <form className="instruction-form" onSubmit={submit}>
      <label className="field-label" htmlFor="instruction-name">Judul</label>
      <input id="instruction-name" className="text-input" type="text" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder="mis. Carikan 20 prospek FMCG Jakarta" required autoFocus/>
      <label className="field-label" htmlFor="instruction-body">Detail (opsional)</label>
      <textarea id="instruction-body" value={body} onChange={(event) => setBody(event.target.value)} onPaste={attachments.onPaste} maxLength={3600} placeholder="Target, kriteria, format hasil, tenggat…"/>
      <ImageAttachField attachments={attachments} disabled={busy}/>
      <BrandSelect value={brandId} onChange={setBrandId}/>
      {boards.length > 1 && <label className="select-label">Board <select value={board} onChange={(event) => setBoard(event.target.value)}>{boards.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>}
      <PicSelect label="PIC (yang mereview hasilnya)" value={pic === 'auto' ? null : pic} people={people} autoPool="review" teams onChange={(next) => setPic(next ?? 'auto')}/>
      <label className="select-label">Setelah review <select value={next} onChange={(event) => setNext(event.target.value as typeof next)}>
        <option value="">Otomatis (disarankan dari agent dan judul)</option>
        {(['development', 'design', 'none'] as const).map((step) => <option key={step} value={step}>{NEXT_LABEL[step]}</option>)}
      </select></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="review-actions"><button type="submit" className="primary-button" disabled={busy || attachments.busy}>{busy ? 'Mengirim…' : 'Kirim ke Naya'}</button><button type="button" className="secondary-button" onClick={onClose}>Batal</button></div>
      <p className="small-note">Tugas masuk ke kolom Triase; AI memutuskan sendiri apakah dikerjakan langsung atau dipecah menjadi subtugas. Setelah AI selesai, PIC (satu orang, semua Designer/Developer, atau Sales/PM yang paling tersedia) menerima WhatsApp dan mereview tiap item di Tugas Saya. Dari sana kartu bisa dilanjutkan ke Designer atau Developer.</p>
    </form>
  </Dialog>
}
