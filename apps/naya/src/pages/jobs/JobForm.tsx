import { ExternalLink, Eraser, Info, LoaderCircle, Plus, ScanText, Send, X } from 'lucide-react'
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react'
import { apiPost } from '../../access.ts'
import { Accordion, Badge, Button, CARD_ICON, ConfirmDialog, CONTROL_ICON, Input, Select } from '../../components/ny-ui/index.ts'
import { BUDGET_TYPE_LABEL, FIELD_GROUPS, FORM_PLATFORMS, GOAL_COPY, PLATFORM_LABEL, SECTION_COPY } from './job-labels.ts'
import { clampFields, cutNotice, jobUrlError, normalizeJobUrl } from './job-input.ts'
import { GOALS, SECTIONS, type JobFields, type Section } from './job-model.ts'
import { extractPageText } from './page-text.ts'

// The job post to analyze (Fase 5C, §5.4): a link, the page's text, a screenshot per part of the page, and any
// field typed by hand. All optional, but at least one; Claude Code reads the rest. The draft (not the
// screenshots) is kept in this browser (localStorage['naya-job-draft-v1'], same key and shape as before) until it
// is sent. The POST /api/jobs body is identical to the old form's.

const DRAFT_KEY = 'naya-job-draft-v1'
const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const PAGE_TEXT_MAX = 30_000
const EXTRA_MAX = 5000
/** Radix Select values cannot be '': "Tidak diketahui" is this sentinel, saved as ''. */
const UNKNOWN = 'unknown'

type Platform = typeof FORM_PLATFORMS[number]
type Draft = { platform: Platform; platformOther: string; jobUrl: string; pageText: string; fields: JobFields; extra: string; goal: 1 | 2 | 3 }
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

/** The two manual fields with fixed answers; the values are what the API stores. */
const CHOICES = {
  budgetType: (Object.keys(BUDGET_TYPE_LABEL) as (keyof typeof BUDGET_TYPE_LABEL)[]).map((value) => ({ value, label: BUDGET_TYPE_LABEL[value] })),
  payVerified: [{ value: 'Ya', label: 'Ya' }, { value: 'Tidak', label: 'Tidak' }],
}

const filledFields = (fields: JobFields) => Object.values(fields).filter((value) => typeof value === 'string' && value.trim()).length

/**
 * One screenshot slot: a file uploader (click or Enter/Space to pick, drop a file on it, or focus it and paste).
 * This is the one drop target the redesign keeps (§1.1, upload, not card drag & drop). "Hapus" sits beside the
 * target, never inside it (no button within a button).
 */
function Dropzone({ section, image, active, onPick, onFocus, onClear }: { section: Section; image?: string; active: boolean; onPick: (file: File) => void; onFocus: () => void; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const copy = SECTION_COPY[section]
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onPick(file)
  }
  return <div className="ny-dropzone" data-over={over || undefined} data-active={active || undefined} data-filled={image ? '' : undefined}>
    <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onPick(file); event.target.value = '' }}/>
    <div className="ny-dropzone-target" tabIndex={0} role="button" aria-label={`Screenshot ${copy.title}: pilih, tarik, atau tempel gambar${image ? ' (sudah ada, pilih lagi untuk mengganti)' : ''}`}
      onFocus={onFocus} onClick={() => { onFocus(); input.current?.click() }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); input.current?.click() } }}
      onDragOver={(event) => { event.preventDefault(); setOver(true); onFocus() }} onDragLeave={() => setOver(false)} onDrop={drop}>
      {image ? <img src={image} alt={`Screenshot ${copy.title}`}/> : <span className="ny-dropzone-icon"><Plus {...CONTROL_ICON}/></span>}
      <span className="ny-dropzone-title">{copy.title}</span>
      <span className="ny-dropzone-hint">{copy.hint}</span>
    </div>
    {image && <Button variant="ghost" className="ny-dropzone-clear" icon={<X {...CARD_ICON}/>} aria-label={`Hapus screenshot ${copy.title}`} onClick={onClear}>Hapus</Button>}
  </div>
}

export function JobForm({ onQueued }: { onQueued: (id: string) => void }) {
  const [draft, setDraft] = useState<Draft>(loadDraft)
  const [images, setImages] = useState<Partial<Record<Section, string>>>({})
  const [activeSection, setActiveSection] = useState<Section>('job')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [manualOpen, setManualOpen] = useState(() => Boolean(draft.fields.title || draft.fields.desc))
  const [confirmReset, setConfirmReset] = useState(false)
  /** The link is checked once the person leaves the box or sends the form; from then on, as they type. */
  const [urlChecked, setUrlChecked] = useState(false)
  const urlInput = useRef<HTMLInputElement>(null)

  useEffect(() => { saveDraft(draft) }, [draft])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const setField = (key: keyof JobFields, value: string) => setDraft((current) => ({ ...current, fields: { ...current.fields, [key]: value } }))

  const addImage = async (section: Section, file: File) => {
    if (!IMAGE_TYPES.includes(file.type)) return setMessage({ ok: false, text: 'Screenshot harus PNG, JPEG, WebP, atau GIF.' })
    if (file.size > MAX_IMAGE_BYTES) return setMessage({ ok: false, text: 'Screenshot lebih dari 3 MB. Potong bagian yang perlu saja.' })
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

  // Fills the form from the pasted page; what it reads replaces what is there, the rest is kept. Each field is
  // cut to what the API takes (a long description, a title over 300 characters), and the note says which.
  const extract = () => {
    const page = extractPageText(draft.pageText)
    const count = Object.keys(page.fields).length
    if (!count) return setMessage({ ok: false, text: 'Tidak ada isian yang dikenali dari teks halaman. Pastikan seluruh halaman tersalin (Ctrl+A).' })
    const { fields, cut } = clampFields(page.fields)
    setDraft((current) => ({
      ...current,
      ...(page.platform ? { platform: page.platform } : {}),
      jobUrl: current.jobUrl.trim() || page.jobUrl || current.jobUrl,
      fields: { ...current.fields, ...fields },
    }))
    setManualOpen(true)
    setMessage({ ok: true, text: [`${count} isian terisi dari teks halaman. Tinjau di "Isian manual" sebelum mengirim.`, cutNotice(cut)].filter(Boolean).join(' ') })
  }

  /** "www.upwork.com/…" gets its https:// in the box itself, so what is sent is what the person sees. */
  const tidyUrl = () => {
    const next = normalizeJobUrl(draft.jobUrl)
    if (next !== draft.jobUrl) set('jobUrl', next)
    setUrlChecked(true)
    return next
  }

  const hasInput = Boolean(draft.jobUrl.trim() || draft.pageText.trim() || draft.fields.title?.trim() || draft.fields.desc?.trim() || Object.keys(images).length)
  const hasAnything = hasInput || Boolean(draft.extra.trim() || draft.platformOther.trim() || filledFields(draft.fields))
  const filled = filledFields(draft.fields)
  const url = draft.jobUrl.trim()
  const urlError = urlChecked ? jobUrlError(normalizeJobUrl(draft.jobUrl)) : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!hasInput) return setMessage({ ok: false, text: 'Isi minimal satu: tautan lowongan, teks halaman, screenshot, atau judul/deskripsi lowongan.' })
    const jobUrl = tidyUrl()
    const invalidUrl = jobUrlError(jobUrl)
    if (invalidUrl) {
      setMessage({ ok: false, text: 'Periksa tautan lowongan sebelum mengirim.' })
      urlInput.current?.focus()
      return
    }
    // A draft from before these limits may hold a longer field; it goes out cut, and the note says so.
    const { fields, cut } = clampFields(draft.fields)
    setBusy(true)
    setMessage(undefined)
    const platform = draft.platform === 'Lainnya' ? (draft.platformOther.trim() || 'Platform lain') : draft.platform
    const result = await apiPost<{ id: string }>('/api/jobs', {
      platform,
      jobUrl,
      ...(draft.pageText.trim() ? { pageText: draft.pageText } : {}),
      fields,
      ...(draft.extra.trim() ? { extra: draft.extra } : {}),
      goal: draft.goal,
      images: (Object.entries(images) as [Section, string][]).map(([section, dataUrl]) => ({ section, dataUrl })),
    })
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    setDraft({ ...EMPTY, platform: draft.platform, platformOther: draft.platformOther, goal: draft.goal })
    setImages({})
    setUrlChecked(false)
    setMessage({ ok: true, text: ['Masuk antrean. Claude Code menganalisisnya dalam 1–3 menit; hasilnya muncul di daftar analisis terbaru.', cutNotice(cut)].filter(Boolean).join(' ') })
    onQueued(result.data.id)
  }

  const reset = () => {
    setDraft(EMPTY)
    setImages({})
    setUrlChecked(false)
    setConfirmReset(false)
    setMessage({ ok: true, text: 'Form dikosongkan.' })
  }

  /** One manual field: a Radix Select for the two choices, a textarea for the description, else a text input. */
  const renderField = ({ key, label, placeholder, max = 100 }: typeof FIELD_GROUPS[number]['fields'][number]) => {
    const id = `ny-job-field-${key}`
    const choices = key in CHOICES ? CHOICES[key as keyof typeof CHOICES] : undefined
    if (choices) {
      return <div className="ny-field" key={key}>
        <span className="ny-label" aria-hidden="true">{label}</span>
        <Select className="ny-field-select" label={label} value={draft.fields[key] || UNKNOWN} onValueChange={(value) => setField(key, value === UNKNOWN ? '' : value)}
          options={[{ value: UNKNOWN, label: 'Tidak diketahui' }, ...choices]}/>
      </div>
    }
    const wide = key === 'title' || key === 'desc'
    return <div className={wide ? 'ny-field ny-field--wide' : 'ny-field'} key={key}>
      <label className="ny-label" htmlFor={id}>{label}</label>
      {key === 'desc'
        ? <textarea id={id} className="ny-textarea" rows={4} maxLength={max} value={draft.fields.desc ?? ''} onChange={(event) => setField(key, event.target.value)} placeholder={placeholder}/>
        : <Input id={id} type="text" maxLength={max} placeholder={placeholder} value={draft.fields[key] ?? ''} onChange={(event) => setField(key, event.target.value)}/>}
    </div>
  }

  return <section className="ny-content-panel ny-job-form" aria-labelledby="ny-job-form-title" onPaste={onPaste}>
    <div className="ny-content-panel-head">
      <h2 id="ny-job-form-title" className="ny-content-panel-title">Analisis lowongan baru</h2>
      <p className="ny-content-panel-lead">Isi apa yang Anda punya: tautan, teks halaman, screenshot, atau isian manual. Yang belum diketahui biarkan kosong; Claude menandainya "tidak diketahui" dan tidak mengarangnya.</p>
    </div>
    <form className="ny-form" onSubmit={submit} noValidate>
      <div className="ny-field">
        <span className="ny-label" id="ny-job-platform-label">Platform</span>
        <div className="ny-segmented" role="group" aria-labelledby="ny-job-platform-label">
          {FORM_PLATFORMS.map((platform) => <Button key={platform} pressed={draft.platform === platform} onClick={() => set('platform', platform)}>{PLATFORM_LABEL[platform]}</Button>)}
        </div>
        {draft.platform === 'Lainnya' && <Input aria-label="Nama platform" placeholder="Nama platform" maxLength={60} value={draft.platformOther} onChange={(event) => set('platformOther', event.target.value)}/>}
      </div>

      <div className="ny-field">
        <label className="ny-label" htmlFor="ny-job-url">Tautan lowongan</label>
        <div className="ny-job-url-row">
          <Input ref={urlInput} id="ny-job-url" type="url" inputMode="url" placeholder="https://www.upwork.com/jobs/~01…" maxLength={2000} value={draft.jobUrl} onChange={(event) => set('jobUrl', event.target.value)}
            onBlur={() => { if (draft.jobUrl.trim()) tidyUrl() }} aria-invalid={urlError ? true : undefined} aria-describedby={urlError ? 'ny-job-url-error ny-job-url-hint' : 'ny-job-url-hint'}/>
          {/^https?:\/\//i.test(url) && <a className="ny-btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink {...CONTROL_ICON}/>Buka tautan<span className="ny-sr-only"> (tab baru)</span></a>}
        </div>
        {urlError && <p className="ny-field-error" id="ny-job-url-error" role="alert">{urlError}</p>}
        <p className="ny-hint" id="ny-job-url-hint">Tanpa http:// atau https://, Naya menambahkan https:// otomatis. Halaman dibaca di server. Bila halaman butuh login atau CAPTCHA, tempel teksnya atau pakai screenshot. Tautan pendek yang tidak terbaca: buka dulu, lalu pakai URL akhir dari bilah alamat.</p>
      </div>

      <Accordion title="Tempel teks halaman" defaultOpen={Boolean(draft.pageText)} className="ny-job-accordion"
        meta={draft.pageText.trim() ? <Badge tone="info"><span className="ny-num">{draft.pageText.length.toLocaleString('id-ID')}</span> karakter</Badge> : undefined}>
        <div className="ny-field">
          <div className="ny-label-row">
            <label className="ny-label" htmlFor="ny-job-page-text">Teks halaman lowongan</label>
            <span className="ny-hint ny-num" aria-hidden="true">{draft.pageText.length.toLocaleString('id-ID')}/{PAGE_TEXT_MAX.toLocaleString('id-ID')}</span>
          </div>
          <textarea id="ny-job-page-text" className="ny-textarea" rows={5} maxLength={PAGE_TEXT_MAX} value={draft.pageText} onChange={(event) => set('pageText', event.target.value)}
            placeholder="Pilih semua teks di halaman lowongan (Ctrl+A), salin, lalu tempel di sini."/>
          <div className="ny-button-row">
            <Button icon={<ScanText {...CONTROL_ICON}/>} onClick={extract} disabled={draft.pageText.trim().length < 50}>Ekstrak teks halaman</Button>
            {draft.pageText.trim().length < 50 && <span className="ny-hint">Tempel minimal 50 karakter untuk mengekstrak.</span>}
          </div>
        </div>
      </Accordion>

      <div className="ny-field">
        <span className="ny-label" id="ny-job-shots-label">Screenshot <span className="ny-hint-inline">(opsional, satu potongan per bagian)</span></span>
        <div className="ny-dropzones" role="group" aria-labelledby="ny-job-shots-label" aria-describedby="ny-job-shots-hint">
          {SECTIONS.map((section) => <Dropzone key={section.id} section={section.id} image={images[section.id]} active={activeSection === section.id} onFocus={() => setActiveSection(section.id)}
            onPick={(file) => void addImage(section.id, file)} onClear={() => setImages((current) => { const next = { ...current }; delete next[section.id]; return next })}/>)}
        </div>
        <p className="ny-hint" id="ny-job-shots-hint">Klik kotak lalu pilih file, tarik gambar ke kotak, atau klik kotak lalu tempel (Ctrl+V). PNG, JPEG, WebP, atau GIF, maks. 3 MB.</p>
      </div>

      <Accordion title="Isian manual" open={manualOpen} onOpenChange={setManualOpen} className="ny-job-accordion"
        meta={filled ? <Badge tone="info"><span className="ny-num">{filled}</span> terisi</Badge> : <span className="ny-hint">opsional</span>}>
        <div className="ny-job-manual">
          <div className="ny-note"><Info {...CARD_ICON}/><p>Isian manual lebih dipercaya daripada hasil bacaan tautan, teks, atau screenshot.</p></div>
          {FIELD_GROUPS.map((group) => <fieldset key={group.id} className="ny-fieldset ny-job-group">
            <legend className="ny-legend">{group.title}</legend>
            <div className="ny-form-grid">
              {group.fields.map(renderField)}
            </div>
          </fieldset>)}
        </div>
      </Accordion>

      <fieldset className="ny-fieldset ny-job-goals">
        <legend className="ny-label">Tujuan analisis</legend>
        {GOALS.map((goal) => <label key={goal.value} className="ny-choice" data-checked={draft.goal === goal.value || undefined}>
          <input type="radio" name="ny-job-goal" checked={draft.goal === goal.value} onChange={() => set('goal', goal.value)}/>
          <span className="ny-choice-text"><span className="ny-choice-title">{GOAL_COPY[goal.value].label}</span><span className="ny-choice-hint">{GOAL_COPY[goal.value].hint}</span></span>
        </label>)}
      </fieldset>

      <div className="ny-field">
        <div className="ny-label-row">
          <label className="ny-label" htmlFor="ny-job-extra">Informasi tambahan <span className="ny-hint-inline">(opsional)</span></label>
          <span className="ny-hint ny-num" aria-hidden="true">{draft.extra.length}/{EXTRA_MAX}</span>
        </div>
        <textarea id="ny-job-extra" className="ny-textarea" rows={3} maxLength={EXTRA_MAX} value={draft.extra} onChange={(event) => set('extra', event.target.value)}
          placeholder="mis. klien pernah bekerja dengan kita, atau sudut yang ingin ditonjolkan"/>
      </div>

      {message && <p className={message.ok ? 'ny-form-success' : 'ny-form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <div className="ny-form-actions">
        <Button icon={<Eraser {...CONTROL_ICON}/>} onClick={() => setConfirmReset(true)} disabled={busy || !hasAnything}>Kosongkan form</Button>
        <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined} icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Send {...CONTROL_ICON}/>}>{busy ? 'Mengirim…' : 'Analisis dengan Claude'}</Button>
      </div>
    </form>
    {confirmReset && <ConfirmDialog title="Kosongkan form?" description="Semua isian, teks halaman, dan screenshot di form ini dihapus, termasuk draf yang tersimpan di browser ini."
      confirmLabel="Kosongkan" tone="danger" onConfirm={reset} onCancel={() => setConfirmReset(false)}/>}
  </section>
}
