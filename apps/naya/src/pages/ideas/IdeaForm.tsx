import { LoaderCircle, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { apiPost } from '../../access.ts'
import { Button, CONTROL_ICON } from '../../components/ny-ui/index.ts'
import { EMPTY_DRAFT, IDEA_MAX, IDEA_MIN, TARGET_MAX, TARGET_MIN, type IdeaDraft } from './idea-model.ts'

const count = (value: string, max: number) => <span className="ny-hint ny-num" aria-hidden="true">{value.length.toLocaleString('id-ID')}/{max.toLocaleString('id-ID')}</span>

/** The idea and its target market. The page holds the draft, so it survives a failed send and a closed dialog. */
export function IdeaForm({ draft: { idea, target }, onDraft, onQueued }: { draft: IdeaDraft; onDraft: (draft: IdeaDraft) => void; onQueued: (id: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (idea.trim().length < IDEA_MIN) return setMessage({ ok: false, text: `Jelaskan idenya minimal ${IDEA_MIN} karakter.` })
    if (target.trim().length < TARGET_MIN) return setMessage({ ok: false, text: 'Isi target market.' })
    setBusy(true)
    setMessage(undefined)
    const result = await apiPost<{ id: string }>('/api/ideas', { idea: idea.trim(), target: target.trim() })
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    onDraft(EMPTY_DRAFT)
    setMessage({ ok: true, text: 'Masuk antrean. Hasilnya muncul di daftar dalam beberapa menit.' })
    onQueued(result.data.id)
  }

  return <form className="ny-form ny-idea-form" onSubmit={submit} noValidate>
    <div className="ny-field">
      <div className="ny-label-row"><label className="ny-label" htmlFor="ny-idea-text">Ide</label>{count(idea, IDEA_MAX)}</div>
      <textarea id="ny-idea-text" className="ny-textarea" rows={6} data-autofocus maxLength={IDEA_MAX} value={idea} onChange={(event) => onDraft({ idea: event.target.value, target })}
        placeholder="Apa yang dijual, masalah yang diselesaikan, kisaran harga, dan apa bedanya dari yang sudah ada"/>
    </div>
    <div className="ny-field">
      <div className="ny-label-row"><label className="ny-label" htmlFor="ny-idea-target">Target market</label>{count(target, TARGET_MAX)}</div>
      <textarea id="ny-idea-target" className="ny-textarea" rows={3} maxLength={TARGET_MAX} value={target} onChange={(event) => onDraft({ idea, target: event.target.value })}
        placeholder="mis. pemilik klinik gigi di kota besar, 1–3 cabang"/>
    </div>
    {message && <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    <div className="ny-form-actions">
      <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined} icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Send {...CONTROL_ICON}/>}>
        {busy ? 'Mengirim…' : 'Cek laku'}
      </Button>
    </div>
  </form>
}
