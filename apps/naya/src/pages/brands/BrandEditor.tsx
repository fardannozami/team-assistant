import { Eye, LoaderCircle, Lock, Plus, Save, Trash2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { apiPost } from '../../access.ts'
import { Badge, Button, CARD_ICON, ConfirmDialog, CONTROL_ICON, IconButton, Select } from '../../components/ny-ui/index.ts'
import { formatDateTime, formatRelative } from '../../format.ts'
import { send } from '../videos/video-model.ts'
import { BrandPromptSheet } from './BrandPromptSheet.tsx'
import { ADDRESSES, EMPTY_BRAND, inputOf, type Brand, type BrandInput, type Claim, type ClaimStatus } from './brand-model.ts'
import { AGENT_NOTE, CLAIM_META, CLAIM_ORDER, DEFAULT_LABEL, DELETE_DESCRIPTION, deleteTitle, LANGUAGE_OPTIONS, NEW_COLOR, READ_ONLY_TEXT, SECTIONS, TONE_SCALES, toneValueText } from './brand-labels.ts'
import { percent } from './brand-page-model.ts'
import { BRAND_LIMITS, brandErrorText, errorsByPath, isHex, sameInput, TAG_LIMITS, validateBrand, type TagField } from './brand-validation.ts'

// One brand's Panduan Brand (Fase 6A, NAYA_REDESIGN_RULES.md §5.5 + R-F6): a header (name, Utama, completeness
// meter and gaps, Pratinjau prompt AI, Hapus brand), the seven sections in one scrolling page, and a save bar that
// sticks to the bottom while there is something to save. Same API as before: POST /api/brands for a new brand,
// PUT /api/brands/:id with the whole BrandInput, DELETE /api/brands/:id. Read-only (canEdit false): every field
// is disabled, nothing can be added or removed; the prompt preview stays.

const TITLE: Record<(typeof SECTIONS)[number]['id'], string> = Object.fromEntries(SECTIONS.map((section) => [section.id, section.title])) as Record<(typeof SECTIONS)[number]['id'], string>

/** A path as a DOM id fragment ("claims.0.claim" becomes "claims-0-claim"). */
const slug = (path: string) => path.replace(/\./g, '-')

function Section({ id, action, children }: { id: (typeof SECTIONS)[number]['id']; action?: ReactNode; children: ReactNode }) {
  return <section className="ny-brand-section" aria-labelledby={`ny-brand-${id}-title`} id={`ny-brand-${id}`}>
    <div className="ny-brand-section-head">
      <h3 id={`ny-brand-${id}-title`} className="ny-section-title">{TITLE[id]}</h3>
      {action}
    </div>
    {children}
  </section>
}

function Counter({ value, max }: { value: string; max: number }) {
  return <span className="ny-hint ny-num" aria-hidden="true">{value.length.toLocaleString('id-ID')}/{max.toLocaleString('id-ID')}</span>
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p className="ny-field-error" id={id}>{message}</p> : null
}

/** A list of short words or names: Enter (or Tambah) adds one, the X removes it. Duplicates are not added. */
function TagList({ field, label, values, placeholder, disabled, error, onChange }: {
  field: TagField; label: string; values: string[]; placeholder: string; disabled: boolean; error?: string; onChange: (next: string[]) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { count, length } = TAG_LIMITS[field]
  const value = draft.trim()
  const duplicate = Boolean(value) && values.some((item) => item.toLocaleLowerCase('id') === value.toLocaleLowerCase('id'))
  const full = values.length >= count
  const add = () => {
    if (!value || duplicate || full) return
    onChange([...values, value])
    setDraft('')
  }
  const remove = (item: string) => {
    onChange(values.filter((other) => other !== item))
    input.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); add() } }
  return <div className="ny-field ny-brand-tags" role="group" aria-labelledby={`${id}-label`}>
    <div className="ny-label-row">
      <span className="ny-label" id={`${id}-label`}>{label}</span>
      <span className="ny-hint ny-num">{values.length}/{count}</span>
    </div>
    {values.length > 0
      ? <ul className="ny-brand-tag-list" aria-label={label}>{values.map((item) => <li key={item} className="ny-brand-tag">
        <span className="ny-brand-tag-text">{item}</span>
        {!disabled && <button type="button" className="ny-brand-tag-remove" aria-label={`Hapus ${item}`} onClick={() => remove(item)}><X {...CARD_ICON}/></button>}
      </li>)}</ul>
      : <p className="ny-hint">Belum ada.</p>}
    {!disabled && <div className="ny-brand-tag-add">
      <input ref={input} className="ny-input" value={draft} maxLength={length} placeholder={placeholder} aria-label={`Tambah ${label}`} data-field={field}
        aria-describedby={duplicate || full ? `${id}-note` : undefined} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown}/>
      <Button icon={<Plus {...CONTROL_ICON}/>} onClick={add} disabled={!value || duplicate || full}>Tambah</Button>
    </div>}
    {!disabled && (duplicate || full) && <p className="ny-hint" id={`${id}-note`}>{full ? `Sudah ${count} item, batas maksimal.` : `"${value}" sudah ada di daftar.`}</p>}
    {error && <p className="ny-field-error">{error}</p>}
  </div>
}

/** A tone scale 0–10 between two words, with its value written out ("4/10"). */
function ToneSlider({ left, right, value, disabled, onChange }: { left: string; right: string; value: number; disabled: boolean; onChange: (value: number) => void }) {
  const id = useId()
  return <div className="ny-brand-tone">
    <div className="ny-label-row">
      <label className="ny-label" htmlFor={id}>{left} – {right}</label>
      <output className="ny-brand-tone-value ny-num" htmlFor={id}>{value}/10</output>
    </div>
    <div className="ny-brand-tone-track">
      <span className="ny-brand-tone-end" aria-hidden="true">{left}</span>
      <input id={id} type="range" className="ny-brand-range" min={0} max={10} step={1} value={value} disabled={disabled}
        aria-valuetext={toneValueText(value, left, right)} onChange={(event) => onChange(Number(event.target.value))}/>
      <span className="ny-brand-tone-end" aria-hidden="true">{right}</span>
    </div>
  </div>
}

export function BrandEditor({ brand, canEdit, notice, onSaved, onDeleted, onDirtyChange, onCancelNew }: {
  brand: Brand | null
  canEdit: boolean
  /** "Tersimpan…" after a save; the page keeps it, since saving a new brand opens it in a fresh editor. */
  notice?: string
  onSaved: (brand: Brand) => void
  onDeleted: (id: string) => void
  /** Whether the form holds changes that are not saved (the page asks before switching brands). */
  onDirtyChange: (dirty: boolean) => void
  /** Leave a brand that is being written (back to the list). */
  onCancelNew: () => void
}) {
  const [base, setBase] = useState<Brand | null>(brand)
  const [draft, setDraft] = useState<BrandInput>(() => inputOf(brand ?? EMPTY_BRAND))
  const [busy, setBusy] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [message, setMessage] = useState<string>()
  const [dialog, setDialog] = useState<'delete' | 'preview'>()
  const [deleteError, setDeleteError] = useState<string>()
  const root = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string>(undefined)

  // The same brand read again (a refresh): take it over unless the form holds changes of its own.
  if (brand && brand !== base && (brand.id !== base?.id || brand.updatedAt !== base?.updatedAt)) {
    const wasDirty = !sameInput(draft, inputOf(base ?? EMPTY_BRAND))
    setBase(brand)
    if (!wasDirty) setDraft(inputOf(brand))
  }

  const dirty = !sameInput(draft, inputOf(base ?? EMPTY_BRAND))
  const off = !canEdit || busy
  const errors = validateBrand(draft)
  const shown = errorsByPath(errors, attempted)
  const errorOf = (path: string) => shown[path]
  const invalid = (path: string) => (shown[path] ? { 'aria-invalid': true as const, 'aria-describedby': `ny-brand-err-${slug(path)}` } : {})

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
  // A row just added (claim, colour, document): its first field takes focus once it is on the page.
  useEffect(() => {
    if (!focusNext.current) return
    root.current?.querySelector<HTMLElement>(`[data-field="${focusNext.current}"]`)?.focus()
    focusNext.current = undefined
  })

  const set = <K extends keyof BrandInput>(key: K, value: BrandInput[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setMessage(undefined)
  }
  const setClaim = (index: number, patch: Partial<Claim>) => set('claims', draft.claims.map((claim, i) => (i === index ? { ...claim, ...patch } : claim)))
  const setDoc = (index: number, patch: Partial<BrandInput['documents'][number]>) => set('documents', draft.documents.map((doc, i) => (i === index ? { ...doc, ...patch } : doc)))
  const setColor = (index: number, value: string) => set('colors', draft.colors.map((color, i) => (i === index ? value : color)))
  const addRow = (path: string, apply: () => void) => { focusNext.current = path; apply() }

  const save = async () => {
    setAttempted(true)
    if (errors.length) {
      const count = new Set(errors.map((error) => error.path)).size
      setMessage(`Ada ${count} isian yang perlu diperbaiki sebelum disimpan.`)
      root.current?.querySelector<HTMLElement>(`[data-field="${errors[0]!.path}"]`)?.focus()
      return
    }
    setBusy(true)
    setMessage(undefined)
    const result = brand ? await send<Brand>('PUT', `/api/brands/${brand.id}`, { ...draft }) : await apiPost<Brand>('/api/brands', { ...draft })
    setBusy(false)
    if (!result.ok) return setMessage(brandErrorText(result.message))
    setAttempted(false)
    setBase(result.data)
    setDraft(inputOf(result.data))
    onSaved(result.data)
  }
  const revert = () => {
    setDraft(inputOf(base ?? EMPTY_BRAND))
    setAttempted(false)
    setMessage(undefined)
  }
  const remove = async () => {
    if (!brand) return
    setBusy(true)
    setDeleteError(undefined)
    const result = await send('DELETE', `/api/brands/${brand.id}`)
    setBusy(false)
    if (!result.ok) return setDeleteError(result.message)
    setDialog(undefined)
    onDeleted(brand.id)
  }

  const title = draft.name.trim() || (brand ? 'Brand tanpa nama' : 'Brand baru')
  const score = brand ? percent(brand.completeness) : 0
  const pending = dirty || !brand
  const claimsFull = draft.claims.length >= BRAND_LIMITS.claimsCount
  const docsFull = draft.documents.length >= BRAND_LIMITS.documentsCount

  return <div className="ny-brand-editor" ref={root}>
    <div className="ny-brand-head">
      <div className="ny-brand-head-top">
        <div className="ny-brand-head-title">
          <h2 className="ny-brand-title">{title}</h2>
          {brand?.isDefault && <Badge tone="success">{DEFAULT_LABEL}</Badge>}
          {!brand && <Badge tone="info">Brand baru</Badge>}
        </div>
        {brand && <div className="ny-brand-head-actions">
          <Button icon={<Eye {...CONTROL_ICON}/>} onClick={() => setDialog('preview')}>Pratinjau prompt AI</Button>
          {canEdit && <Button variant="ghost" className="ny-brand-delete" icon={<Trash2 {...CONTROL_ICON}/>} disabled={busy}
            onClick={() => { setDeleteError(undefined); setDialog('delete') }}>Hapus brand</Button>}
        </div>}
      </div>
      {brand && <div className="ny-brand-meter-row">
        <span className="ny-brand-meter" role="img" aria-label={`Kelengkapan ${score}%`}><span style={{ width: `${score}%` }}/></span>
        <span className="ny-brand-meter-text ny-num" aria-hidden="true">Kelengkapan {score}%</span>
      </div>}
      {brand && brand.gaps.length > 0 && <p className="ny-hint">Belum lengkap: {brand.gaps.join(', ')}.</p>}
      {brand?.updatedAt && <p className="ny-hint" title={formatDateTime(brand.updatedAt)}>Terakhir diubah {brand.updatedBy ? `oleh ${brand.updatedBy} ` : ''}{formatRelative(brand.updatedAt)}.</p>}
      <p className="ny-hint">{AGENT_NOTE}</p>
      {!canEdit && <div className="ny-note"><Lock {...CARD_ICON}/><p>{READ_ONLY_TEXT}</p></div>}
      {notice && !dirty && <p className="ny-form-success" role="status">{notice}</p>}
    </div>

    <Section id="identity">
      <div className="ny-form-grid ny-brand-grid">
        <div className="ny-field">
          <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-name">Nama merek <span className="ny-required">(wajib)</span></label><Counter value={draft.name} max={BRAND_LIMITS.name}/></div>
          <input id="ny-brand-name" className="ny-input" data-field="name" value={draft.name} disabled={off} maxLength={BRAND_LIMITS.name} placeholder="Digdaya" required
            onChange={(event) => set('name', event.target.value)} {...invalid('name')}/>
          <FieldError id="ny-brand-err-name" message={errorOf('name')}/>
        </div>
        <div className="ny-field">
          <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-legal">Nama legal</label><Counter value={draft.legalName} max={BRAND_LIMITS.legalName}/></div>
          <input id="ny-brand-legal" className="ny-input" data-field="legalName" value={draft.legalName} disabled={off} maxLength={BRAND_LIMITS.legalName} placeholder="PT Digdaya Inovasi Gemilang"
            onChange={(event) => set('legalName', event.target.value)} {...invalid('legalName')}/>
          <FieldError id="ny-brand-err-legalName" message={errorOf('legalName')}/>
        </div>
        <div className="ny-field ny-field--wide">
          <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-tagline">Tagline</label><Counter value={draft.tagline} max={BRAND_LIMITS.tagline}/></div>
          <input id="ny-brand-tagline" className="ny-input" data-field="tagline" value={draft.tagline} disabled={off} maxLength={BRAND_LIMITS.tagline}
            onChange={(event) => set('tagline', event.target.value)} {...invalid('tagline')}/>
          <FieldError id="ny-brand-err-tagline" message={errorOf('tagline')}/>
        </div>
        <div className="ny-field ny-field--wide">
          <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-positioning">Positioning <span className="ny-hint-inline">(1–2 kalimat)</span></label><Counter value={draft.positioning} max={BRAND_LIMITS.positioning}/></div>
          <textarea id="ny-brand-positioning" className="ny-textarea" data-field="positioning" rows={3} value={draft.positioning} disabled={off} maxLength={BRAND_LIMITS.positioning}
            onChange={(event) => set('positioning', event.target.value)} {...invalid('positioning')}/>
          <FieldError id="ny-brand-err-positioning" message={errorOf('positioning')}/>
        </div>
      </div>
      <label className="ny-check" data-disabled={off || undefined}>
        <input type="checkbox" checked={draft.isDefault} disabled={off} onChange={(event) => set('isDefault', event.target.checked)}/>
        <span className="ny-check-text">Brand utama (terpilih otomatis saat memberi instruksi)</span>
      </label>
    </Section>

    <Section id="voice">
      <div className="ny-brand-tones">
        {TONE_SCALES.map((scale) => <ToneSlider key={scale.key} left={scale.left} right={scale.right} value={draft[scale.key]} disabled={off} onChange={(value) => set(scale.key, value)}/>)}
      </div>
      <div className="ny-form-grid ny-brand-grid">
        <div className="ny-field">
          <span className="ny-label">Bahasa utama</span>
          <Select className="ny-field-select" label="Bahasa utama" value={draft.language} disabled={off} options={LANGUAGE_OPTIONS}
            onValueChange={(value) => set('language', value as BrandInput['language'])}/>
        </div>
        <div className="ny-field">
          <span className="ny-label">Sapaan ke klien</span>
          <Select className="ny-field-select" label="Sapaan ke klien" value={draft.address} disabled={off} options={ADDRESSES.map((value) => ({ value, label: value }))}
            onValueChange={(value) => set('address', value as BrandInput['address'])}/>
        </div>
      </div>
      <div className="ny-field">
        <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-sample">Contoh tulisan yang disukai</label><Counter value={draft.sampleWriting} max={BRAND_LIMITS.sampleWriting}/></div>
        <textarea id="ny-brand-sample" className="ny-textarea" data-field="sampleWriting" rows={4} value={draft.sampleWriting} disabled={off} maxLength={BRAND_LIMITS.sampleWriting}
          placeholder="Tempel 1–3 paragraf email atau post yang mewakili suara brand ini" onChange={(event) => set('sampleWriting', event.target.value)} {...invalid('sampleWriting')}/>
        <FieldError id="ny-brand-err-sampleWriting" message={errorOf('sampleWriting')}/>
      </div>
    </Section>

    <Section id="services">
      <TagList field="services" label="Layanan" values={draft.services} disabled={off} placeholder="mis. Web Development" error={errorOf('services')} onChange={(next) => set('services', next)}/>
      <TagList field="industries" label="Industri yang dilayani" values={draft.industries} disabled={off} placeholder="mis. FMCG" error={errorOf('industries')} onChange={(next) => set('industries', next)}/>
    </Section>

    <Section id="words">
      <TagList field="requiredWords" label="Wajib" values={draft.requiredWords} disabled={off} placeholder="mis. Ajakan konsultasi di penutup" error={errorOf('requiredWords')} onChange={(next) => set('requiredWords', next)}/>
      <TagList field="bannedWords" label="Dilarang" values={draft.bannedWords} disabled={off} placeholder="mis. termurah" error={errorOf('bannedWords')} onChange={(next) => set('bannedWords', next)}/>
    </Section>

    <Section id="claims" action={canEdit && <Button icon={<Plus {...CONTROL_ICON}/>} disabled={off || claimsFull}
      onClick={() => addRow(`claims.${draft.claims.length}.claim`, () => set('claims', [...draft.claims, { claim: '', source: '', status: 'needs_proof' }]))}>Tambah klaim</Button>}>
      {draft.claims.length === 0
        ? <p className="ny-hint">Belum ada klaim. Tanpa daftar ini, agent tidak menulis angka, hasil, nama klien, atau testimoni.</p>
        : <>
          <div className="ny-brand-row-head ny-brand-row--claim" aria-hidden="true"><span>Klaim</span><span>Sumber bukti</span><span>Status</span></div>
          <ol className="ny-brand-rows">{draft.claims.map((claim, index) => {
            const at = `claims.${index}`
            const rowErrors = [errorOf(`${at}.claim`), errorOf(`${at}.source`)].filter(Boolean)
            return <li key={index} className="ny-brand-row ny-brand-row--claim">
              <input className="ny-input" data-field={`${at}.claim`} value={claim.claim} disabled={off} maxLength={BRAND_LIMITS.claimLength} placeholder="Klaim, mis. 20.000+ pengguna"
                aria-label={`Klaim ${index + 1}`} onChange={(event) => setClaim(index, { claim: event.target.value })} {...invalid(`${at}.claim`)}/>
              <input className="ny-input" data-field={`${at}.source`} value={claim.source} disabled={off} maxLength={BRAND_LIMITS.sourceLength} placeholder="Sumber bukti"
                aria-label={`Sumber bukti klaim ${index + 1}`} onChange={(event) => setClaim(index, { source: event.target.value })} {...invalid(`${at}.source`)}/>
              <Select className="ny-field-select" label={`Status klaim ${index + 1}`} value={claim.status} disabled={off}
                options={CLAIM_ORDER.map((status) => ({ value: status, label: CLAIM_META[status].label }))} onValueChange={(value) => setClaim(index, { status: value as ClaimStatus })}/>
              {canEdit && <IconButton label={`Hapus klaim ${index + 1}`} className="ny-brand-row-remove" disabled={off} onClick={() => set('claims', draft.claims.filter((_, i) => i !== index))}><Trash2 {...CONTROL_ICON}/></IconButton>}
              {rowErrors.length > 0 && <div className="ny-brand-row-errors">
                <FieldError id={`ny-brand-err-${slug(`${at}.claim`)}`} message={errorOf(`${at}.claim`)}/>
                <FieldError id={`ny-brand-err-${slug(`${at}.source`)}`} message={errorOf(`${at}.source`)}/>
              </div>}
            </li>
          })}</ol>
        </>}
      <FieldError id="ny-brand-err-claims" message={errorOf('claims')}/>
      <p className="ny-hint">Agent hanya memakai klaim berstatus <strong>{CLAIM_META.allowed.label}</strong>; yang butuh bukti tidak ditulis.</p>
    </Section>

    <Section id="visual">
      <div className="ny-form-grid ny-brand-grid">
        <div className="ny-field">
          <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-fonts">Font</label><Counter value={draft.fonts} max={BRAND_LIMITS.fonts}/></div>
          <input id="ny-brand-fonts" className="ny-input" data-field="fonts" value={draft.fonts} disabled={off} maxLength={BRAND_LIMITS.fonts} placeholder="mis. Urbanist (judul & isi)"
            onChange={(event) => set('fonts', event.target.value)} {...invalid('fonts')}/>
          <FieldError id="ny-brand-err-fonts" message={errorOf('fonts')}/>
        </div>
        <div className="ny-field">
          <label className="ny-label" htmlFor="ny-brand-logo">Link logo</label>
          <input id="ny-brand-logo" className="ny-input" data-field="logoUrl" type="url" inputMode="url" value={draft.logoUrl} disabled={off} maxLength={BRAND_LIMITS.logoUrl} placeholder="https://…/logo.svg"
            onChange={(event) => set('logoUrl', event.target.value)} {...invalid('logoUrl')}/>
          <FieldError id="ny-brand-err-logoUrl" message={errorOf('logoUrl')}/>
        </div>
      </div>
      <div className="ny-field" role="group" aria-labelledby="ny-brand-colors-label">
        <div className="ny-label-row"><span className="ny-label" id="ny-brand-colors-label">Warna <span className="ny-hint-inline">(utama dulu)</span></span><span className="ny-hint ny-num">{draft.colors.length}/{BRAND_LIMITS.colorsCount}</span></div>
        {draft.colors.length > 0 ? <ul className="ny-brand-colors">{draft.colors.map((color, index) => {
          const path = `colors.${index}`
          return <li key={index} className="ny-brand-color">
            <input type="color" className="ny-brand-color-picker" value={isHex(color) ? color.trim() : NEW_COLOR} disabled={off} aria-label={`Pilih warna ${index + 1}`}
              onChange={(event) => setColor(index, event.target.value.toUpperCase())}/>
            <input className="ny-input ny-brand-hex" data-field={path} value={color} disabled={off} maxLength={7} spellCheck={false} autoComplete="off" aria-label={`Kode hex warna ${index + 1}`}
              onChange={(event) => setColor(index, event.target.value.toUpperCase())} {...invalid(path)}/>
            {canEdit && <IconButton label={`Hapus warna ${color}`} className="ny-brand-row-remove" disabled={off} onClick={() => set('colors', draft.colors.filter((_, i) => i !== index))}><X {...CONTROL_ICON}/></IconButton>}
            <FieldError id={`ny-brand-err-${slug(path)}`} message={errorOf(path)}/>
          </li>
        })}</ul> : <p className="ny-hint">Belum ada warna.</p>}
        {canEdit && draft.colors.length < BRAND_LIMITS.colorsCount && <Button className="ny-brand-add-inline" icon={<Plus {...CONTROL_ICON}/>} disabled={off}
          onClick={() => addRow(`colors.${draft.colors.length}`, () => set('colors', [...draft.colors, NEW_COLOR]))}>Tambah warna</Button>}
      </div>
      <div className="ny-field">
        <div className="ny-label-row"><label className="ny-label" htmlFor="ny-brand-visual">Catatan visual</label><Counter value={draft.visualNotes} max={BRAND_LIMITS.visualNotes}/></div>
        <textarea id="ny-brand-visual" className="ny-textarea" data-field="visualNotes" rows={3} value={draft.visualNotes} disabled={off} maxLength={BRAND_LIMITS.visualNotes}
          placeholder="mis. banyak ruang kosong, ilustrasi garis, hindari foto stok" onChange={(event) => set('visualNotes', event.target.value)} {...invalid('visualNotes')}/>
        <FieldError id="ny-brand-err-visualNotes" message={errorOf('visualNotes')}/>
      </div>
    </Section>

    <Section id="legal" action={canEdit && <Button icon={<Plus {...CONTROL_ICON}/>} disabled={off || docsFull}
      onClick={() => addRow(`documents.${draft.documents.length}.label`, () => set('documents', [...draft.documents, { label: '', url: '' }]))}>Tambah dokumen</Button>}>
      {draft.documents.length === 0
        ? <p className="ny-hint">Company profile, NIB & akta, NPWP, studi kasus yang boleh dipublikasi: tempel link-nya (Drive, Figma, website).</p>
        : <>
          <div className="ny-brand-row-head ny-brand-row--doc" aria-hidden="true"><span>Nama dokumen</span><span>Link</span></div>
          <ol className="ny-brand-rows">{draft.documents.map((doc, index) => {
            const at = `documents.${index}`
            const rowErrors = [errorOf(`${at}.label`), errorOf(`${at}.url`)].filter(Boolean)
            return <li key={index} className="ny-brand-row ny-brand-row--doc">
              <input className="ny-input" data-field={`${at}.label`} value={doc.label} disabled={off} maxLength={BRAND_LIMITS.documentLabel} placeholder="mis. Company profile v2025"
                aria-label={`Nama dokumen ${index + 1}`} onChange={(event) => setDoc(index, { label: event.target.value })} {...invalid(`${at}.label`)}/>
              <input className="ny-input" data-field={`${at}.url`} type="url" inputMode="url" value={doc.url} disabled={off} maxLength={BRAND_LIMITS.documentUrl} placeholder="https://…"
                aria-label={`Link dokumen ${index + 1}`} onChange={(event) => setDoc(index, { url: event.target.value })} {...invalid(`${at}.url`)}/>
              {canEdit && <IconButton label={`Hapus dokumen ${index + 1}`} className="ny-brand-row-remove" disabled={off} onClick={() => set('documents', draft.documents.filter((_, i) => i !== index))}><Trash2 {...CONTROL_ICON}/></IconButton>}
              {rowErrors.length > 0 && <div className="ny-brand-row-errors">
                <FieldError id={`ny-brand-err-${slug(`${at}.label`)}`} message={errorOf(`${at}.label`)}/>
                <FieldError id={`ny-brand-err-${slug(`${at}.url`)}`} message={errorOf(`${at}.url`)}/>
              </div>}
            </li>
          })}</ol>
        </>}
      <FieldError id="ny-brand-err-documents" message={errorOf('documents')}/>
    </Section>

    {canEdit && <div className="ny-brand-savebar" data-state={pending ? 'pending' : 'clean'} role="region" aria-label="Simpan Panduan Brand">
      <div className="ny-brand-savebar-status">
        {dirty ? <Badge tone="warning">Belum disimpan</Badge>
          : !brand ? <span className="ny-hint">Isi nama merek, lalu simpan untuk menambah brand ini.</span>
            : <span className="ny-hint">Semua perubahan tersimpan.</span>}
        {message && <p className="ny-form-error" role="alert">{message}</p>}
      </div>
      <div className="ny-form-actions">
        {brand ? dirty && <Button variant="ghost" onClick={revert} disabled={busy}>Batalkan perubahan</Button>
          : <Button variant="ghost" onClick={onCancelNew} disabled={busy}>Batal</Button>}
        <Button variant="primary" onClick={() => void save()} disabled={!dirty || busy} aria-busy={busy || undefined}
          icon={busy ? <LoaderCircle {...CONTROL_ICON} className="ny-spin"/> : <Save {...CONTROL_ICON}/>}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</Button>
      </div>
    </div>}

    {dialog === 'delete' && brand && <ConfirmDialog title={deleteTitle(brand.name)} description={DELETE_DESCRIPTION} tone="danger" confirmLabel="Hapus brand"
      busy={busy} error={deleteError} onConfirm={() => void remove()} onCancel={() => setDialog(undefined)}/>}
    {dialog === 'preview' && brand && <BrandPromptSheet brand={brand} dirty={dirty} onClose={() => setDialog(undefined)}/>}
  </div>
}
