import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react'
import { apiPost } from '../../access.ts'
import { GOALS, SECTIONS, type JobFields, type Section } from './job-model.ts'
import { extractPageText } from './page-text.ts'

// The job post to analyze: a link, the page's text, a screenshot per part of the page, and any field
// typed by hand. All optional, but at least one; Claude Code reads the rest. The draft (not the
// screenshots) is kept in this browser until it is sent.

const DRAFT_KEY = 'naya-job-draft-v1'
const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const PLATFORMS = ['Upwork', 'Contra', 'Lainnya'] as const

type Draft = { platform: typeof PLATFORMS[number]; platformOther: string; jobUrl: string; pageText: string; fields: JobFields; extra: string; goal: 1 | 2 | 3 }
const EMPTY: Draft = { platform: 'Upwork', platformOther: '', jobUrl: '', pageText: '', fields: {}, extra: '', goal: 2 }

function loadDraft(): Draft {
  try {
    const saved = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? 'null') as Partial<Draft> | null
    return saved && typeof saved === 'object' ? { ...EMPTY, ...saved, fields: { ...saved.fields } } : EMPTY
  } catch {
    return EMPTY
  }
}

function saveDraft(draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    else window.localStorage.removeItem(DRAFT_KEY)
  } catch { /* private mode: the draft lives only in this tab */ }
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })
}

const TEXT_FIELDS: { key: keyof JobFields; label: string; group: 'job' | 'client' | 'competition'; placeholder?: string }[] = [
  { key: 'budget', label: 'Budget / rate', group: 'job', placeholder: 'mis. $25–40/jam atau $1,500' },
  { key: 'duration', label: 'Durasi', group: 'job', placeholder: 'mis. 1 to 3 months' },
  { key: 'level', label: 'Experience level / connects', group: 'job', placeholder: 'mis. Expert · 16 connects' },
  { key: 'spent', label: 'Total spent', group: 'client', placeholder: 'mis. $40K' },
  { key: 'hireRate', label: 'Hire rate', group: 'client', placeholder: 'mis. 72%' },
  { key: 'rating', label: 'Rating klien', group: 'client', placeholder: 'mis. 4.9' },
  { key: 'posted', label: 'Jobs posted', group: 'client' },
  { key: 'location', label: 'Lokasi', group: 'client' },
  { key: 'clientNote', label: 'Catatan klien lain', group: 'client' },
  { key: 'proposals', label: 'Jumlah proposal', group: 'competition', placeholder: 'mis. 10 to 15' },
  { key: 'interviewing', label: 'Interviewing', group: 'competition' },
  { key: 'invites', label: 'Invites sent', group: 'competition' },
  { key: 'lastViewed', label: 'Last viewed by client', group: 'competition' },
  { key: 'postedAgo', label: 'Diposting', group: 'competition', placeholder: 'mis. 2 hours ago' },
]

function Dropzone({ section, image, active, onPick, onFocus, onClear }: { section: typeof SECTIONS[number]; image?: string; active: boolean; onPick: (file: File) => void; onFocus: () => void; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onPick(file)
  }
  // The file input sits outside the box: a click on it must not bubble back into the box's own click.
  return <><input ref={input} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onPick(file); event.target.value = '' }}/>
    <div className={`job-dropzone${over ? ' over' : ''}${active ? ' active' : ''}${image ? ' filled' : ''}`} tabIndex={0} role="button" aria-label={`Screenshot ${section.title}: pilih, tarik, atau tempel gambar`}
    onFocus={onFocus} onClick={() => { onFocus(); input.current?.click() }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); input.current?.click() } }}
    onDragOver={(event) => { event.preventDefault(); setOver(true); onFocus() }} onDragLeave={() => setOver(false)} onDrop={drop}>
    {image ? <img src={image} alt={`Screenshot ${section.title}`}/> : <span className="job-dropzone-empty">＋</span>}
    <strong>{section.title}</strong>
    <small>{section.hint}</small>
    {image && <button type="button" className="link-button" onClick={(event) => { event.stopPropagation(); onClear() }}>Hapus</button>}
  </div></>
}

export function JobForm({ onQueued }: { onQueued: (id: string) => void }) {
  const [draft, setDraft] = useState<Draft>(loadDraft)
  const [images, setImages] = useState<Partial<Record<Section, string>>>({})
  const [activeSection, setActiveSection] = useState<Section>('job')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  useEffect(() => { saveDraft(draft) }, [draft])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const setField = (key: keyof JobFields, value: string) => setDraft((current) => ({ ...current, fields: { ...current.fields, [key]: value } }))

  const addImage = async (section: Section, file: File) => {
    if (!IMAGE_TYPES.includes(file.type)) return setMessage({ ok: false, text: 'Screenshot harus PNG, JPEG, WebP atau GIF.' })
    if (file.size > MAX_IMAGE_BYTES) return setMessage({ ok: false, text: 'Screenshot lebih dari 3 MB. Crop bagian yang perlu saja.' })
    try {
      const url = await readDataUrl(file)
      setImages((current) => ({ ...current, [section]: url }))
      setMessage(undefined)
    } catch (error) {
      setMessage({ ok: false, text: (error as Error).message })
    }
  }

  // A screenshot pasted anywhere outside a text box goes to the part last chosen.
  const onPaste = (event: ClipboardEvent) => {
    const target = event.target as HTMLElement
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
    const item = [...event.clipboardData.items].find((entry) => entry.type.startsWith('image/'))
    const file = item?.getAsFile()
    if (!file) return
    event.preventDefault()
    void addImage(activeSection, file)
  }

  // Fills the form from the pasted page; what it reads replaces what is there, the rest is kept.
  const extract = () => {
    const page = extractPageText(draft.pageText)
    const count = Object.keys(page.fields).length
    if (!count) return setMessage({ ok: false, text: 'Tidak ada field yang dikenali dari teks halaman. Pastikan seluruh halaman tersalin (Ctrl+A).' })
    setDraft((current) => ({
      ...current,
      ...(page.platform ? { platform: page.platform } : {}),
      jobUrl: current.jobUrl.trim() || page.jobUrl || current.jobUrl,
      fields: { ...current.fields, ...page.fields },
    }))
    setMessage({ ok: true, text: `${count} field terisi dari teks halaman. Tinjau di “Isi manual” sebelum mengirim.` })
  }

  const hasInput = Boolean(draft.jobUrl.trim() || draft.pageText.trim() || draft.fields.title?.trim() || draft.fields.desc?.trim() || Object.keys(images).length)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setMessage(undefined)
    const platform = draft.platform === 'Lainnya' ? (draft.platformOther.trim() || 'Platform lain') : draft.platform
    const result = await apiPost<{ id: string }>('/api/jobs', {
      platform,
      jobUrl: draft.jobUrl.trim(),
      ...(draft.pageText.trim() ? { pageText: draft.pageText } : {}),
      fields: draft.fields,
      ...(draft.extra.trim() ? { extra: draft.extra } : {}),
      goal: draft.goal,
      images: (Object.entries(images) as [Section, string][]).map(([section, dataUrl]) => ({ section, dataUrl })),
    })
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    setDraft({ ...EMPTY, platform: draft.platform, platformOther: draft.platformOther, goal: draft.goal })
    setImages({})
    setMessage({ ok: true, text: 'Masuk antrean. Claude Code menganalisisnya dalam 1–3 menit; hasilnya muncul di bawah.' })
    onQueued(result.data.id)
  }

  const reset = () => {
    setDraft(EMPTY)
    setImages({})
    setMessage({ ok: true, text: 'Form dikosongkan.' })
  }

  return <section className="card job-form-card" aria-labelledby="job-form-title" onPaste={onPaste}>
    <h2 id="job-form-title">Analisis lowongan baru</h2>
    <p className="muted">Isi apa yang Anda punya: link, teks halaman, screenshot, atau field manual. Kolom yang belum diketahui biarkan kosong; Claude menandainya sebagai “tidak diketahui” dan tidak mengarangnya.</p>
    <form className="instruction-form" onSubmit={submit}>
      <fieldset className="segmented">
        <legend className="field-label">Platform</legend>
        {PLATFORMS.map((platform) => <label key={platform} className={draft.platform === platform ? 'active' : ''}><input type="radio" name="job-platform" checked={draft.platform === platform} onChange={() => set('platform', platform)}/> {platform === 'Lainnya' ? 'Platform lain' : platform}</label>)}
      </fieldset>
      {draft.platform === 'Lainnya' && <input type="text" className="search-input" aria-label="Nama platform" placeholder="Nama platform" maxLength={60} value={draft.platformOther} onChange={(event) => set('platformOther', event.target.value)}/>}

      <label className="field-label" htmlFor="job-url">Link lowongan</label>
      <div className="job-url-row">
        <input id="job-url" type="url" className="search-input" placeholder="https://www.upwork.com/jobs/~01…" maxLength={2000} value={draft.jobUrl} onChange={(event) => set('jobUrl', event.target.value)}/>
        {/^https?:\/\//i.test(draft.jobUrl.trim()) && <a className="secondary-button" href={draft.jobUrl.trim()} target="_blank" rel="noopener noreferrer">Buka link ↗</a>}
      </div>
      <p className="small-note muted">Halaman dibaca di server. Bila halaman butuh login atau CAPTCHA, tempel teksnya atau pakai screenshot. Link pendek yang tidak terbaca: buka dulu, lalu pakai URL akhir dari address bar.</p>

      <details className="job-details" open={Boolean(draft.pageText)}>
        <summary>Atau tempel teks halaman</summary>
        <textarea aria-label="Teks halaman lowongan" maxLength={30000} value={draft.pageText} onChange={(event) => set('pageText', event.target.value)} placeholder="Pilih semua teks di halaman lowongan (Ctrl+A), salin, lalu tempel di sini."/>
        <button type="button" className="secondary-button job-extract" onClick={extract} disabled={draft.pageText.trim().length < 50}>Ekstrak teks halaman</button>
      </details>

      <span className="field-label">Screenshot (opsional, satu crop per bagian)</span>
      <div className="job-dropzones">
        {SECTIONS.map((section) => <Dropzone key={section.id} section={section} image={images[section.id]} active={activeSection === section.id} onFocus={() => setActiveSection(section.id)} onPick={(file) => void addImage(section.id, file)} onClear={() => setImages((current) => { const next = { ...current }; delete next[section.id]; return next })}/>)}
      </div>
      <p className="small-note muted">Klik kotak lalu pilih file, tarik gambar ke kotak, atau klik kotak lalu tempel (Ctrl+V).</p>

      <details className="job-details" open={Boolean(draft.fields.title || draft.fields.desc)}>
        <summary>Isi manual (opsional, lebih dipercaya daripada hasil bacaan)</summary>
        <div className="job-fields">
          <label className="job-field wide">Job title<input type="text" className="search-input" maxLength={300} value={draft.fields.title ?? ''} onChange={(event) => setField('title', event.target.value)}/></label>
          <label className="job-field wide">Job description<textarea maxLength={20000} value={draft.fields.desc ?? ''} onChange={(event) => setField('desc', event.target.value)} placeholder="Termasuk screening questions bila ada"/></label>
          <label className="job-field">Tipe budget<select className="search-input" value={draft.fields.budgetType ?? ''} onChange={(event) => setField('budgetType', event.target.value)}><option value="">Tidak diketahui</option><option>Hourly</option><option>Fixed price</option></select></label>
          <label className="job-field">Payment verified<select className="search-input" value={draft.fields.payVerified ?? ''} onChange={(event) => setField('payVerified', event.target.value)}><option value="">Tidak diketahui</option><option>Ya</option><option>Tidak</option></select></label>
          {TEXT_FIELDS.map((field) => <label key={field.key} className="job-field">{field.label}<input type="text" className="search-input" maxLength={field.key === 'clientNote' ? 1000 : 100} placeholder={field.placeholder} value={draft.fields[field.key] ?? ''} onChange={(event) => setField(field.key, event.target.value)}/></label>)}
        </div>
      </details>

      <fieldset className="job-goals">
        <legend className="field-label">Tujuan analisis</legend>
        {GOALS.map((goal) => <label key={goal.value} className={draft.goal === goal.value ? 'active' : ''}><input type="radio" name="job-goal" checked={draft.goal === goal.value} onChange={() => set('goal', goal.value)}/><span><b>{goal.label}</b><small>{goal.hint}</small></span></label>)}
      </fieldset>

      <label className="field-label" htmlFor="job-extra">Informasi tambahan (opsional)</label>
      <textarea id="job-extra" maxLength={5000} value={draft.extra} onChange={(event) => set('extra', event.target.value)} placeholder="mis. klien pernah kerja dengan kita, atau sudut yang ingin ditonjolkan"/>

      <div className="job-actions">
        <button type="submit" className="primary-button" disabled={busy || !hasInput}>{busy ? 'Mengirim…' : 'Analisis dengan Claude'}</button>
        <button type="button" className="secondary-button" onClick={reset} disabled={busy}>Kosongkan form</button>
      </div>
      {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    </form>
  </section>
}
