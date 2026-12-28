import { LoaderCircle, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { apiPost } from '../../access.ts'
import { Button, CONTROL_ICON } from '../../components/ny-ui/index.ts'
import { IDEA_MAX, IDEA_MIN, TARGET_MAX, TARGET_MIN } from './idea-model.ts'

const count = (value: string, max: number) => <span className="ny-hint ny-num" aria-hidden="true">{value.length.toLocaleString('id-ID')}/{max.toLocaleString('id-ID')}</span>

/** The idea and its target market; what is typed stays when sending fails. */
export function IdeaForm({ onQueued }: { onQueued: (id: string) => void }) {
  const [idea, setIdea] = useState('')
  const [target, setTarget] = useState('')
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
    setIdea('')
    setTarget('')
    setMessage({ ok: true, text: 'Masuk antrean. Hasilnya muncul di daftar dalam beberapa menit.' })
    onQueued(result.data.id)
  }

  return <section className="ny-content-panel" aria-labelledby="ny-idea-form-title">
    <div className="ny-content-panel-head">
      <h2 id="ny-idea-form-title" className="ny-content-panel-title">Cek ide baru</h2>
      <p className="ny-content-panel-lead">Dewan marketing simulasi menilai apakah ide ini bakal laku di target market Anda, di mana para penasihat berbeda pendapat, dan apa yang perlu diuji dulu.</p>
    </div>
    <form className="ny-form" onSubmit={submit} noValidate>
      <div className="ny-field">
        <div className="ny-label-row"><label className="ny-label" htmlFor="ny-idea-text">Ide</label>{count(idea, IDEA_MAX)}</div>
        <textarea id="ny-idea-text" className="ny-textarea" rows={7} maxLength={IDEA_MAX} value={idea} onChange={(event) => setIdea(event.target.value)}
          placeholder="Apa yang dijual, masalah yang diselesaikan, kisaran harga, dan apa bedanya dari yang sudah ada"/>
      </div>
      <div className="ny-field">
        <div className="ny-label-row"><label className="ny-label" htmlFor="ny-idea-target">Target market</label>{count(target, TARGET_MAX)}</div>
        <textarea id="ny-idea-target" className="ny-textarea" rows={3} maxLength={TARGET_MAX} value={target} onChange={(event) => setTarget(event.target.value)}
          placeholder="mis. pemilik klinik gigi di kota besar, 1–3 cabang"/>
      </div>
      {message && <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <div className="ny-form-actions">
        <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined} icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Send {...CONTROL_ICON}/>}>
          {busy ? 'Mengirim…' : 'Cek laku'}
        </Button>
      </div>
    </form>
  </section>
}
