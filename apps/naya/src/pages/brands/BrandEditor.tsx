import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { apiFetch } from '../../api.ts'
import { apiPost } from '../../access.ts'
import { formatRelative } from '../../format.ts'
import { describeFailure } from '../../request-state.ts'
import { send } from '../videos/video-model.ts'
import { ADDRESSES, CLAIM_STATUS, EMPTY_BRAND, inputOf, type Brand, type BrandInput, type Claim, type ClaimStatus } from './brand-model.ts'

// One brand's bible, in the sections of the design (13 · Pengaturan — Brand Bible): identity, voice,
// services and industries, required and banned words, claims, visual assets, legal and portfolio.

function Section({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) {
  return <section className="card brand-section"><div className="brand-section-head"><h3>{title}</h3>{badge}</div>{children}</section>
}

/** A list of short words or names: Enter (or the button) adds one, × removes it. */
function Tags({ label, values, onChange, placeholder, disabled }: { label: string; values: string[]; onChange: (next: string[]) => void; placeholder: string; disabled: boolean }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const value = draft.trim()
    if (value && !values.includes(value)) onChange([...values, value])
    setDraft('')
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); add() } }
  return <div className="brand-tags">
    <span className="field-label">{label}</span>
    <div className="brand-tag-list">{values.map((value) => <span key={value} className="brand-tag">{value}{!disabled && <button type="button" aria-label={`Hapus ${value}`} onClick={() => onChange(values.filter((item) => item !== value))}>×</button>}</span>)}
      {values.length === 0 && <span className="muted small-note">Belum ada.</span>}</div>
    {!disabled && <div className="brand-row"><input className="text-input" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} maxLength={200} aria-label={`Tambah ${label}`}/><button type="button" className="secondary-button" onClick={add} disabled={!draft.trim()}>+ Tambah</button></div>}
  </div>
}

function Slider({ left, right, value, onChange, disabled }: { left: string; right: string; value: number; onChange: (value: number) => void; disabled: boolean }) {
  return <label className="brand-slider"><span>{left}</span><input type="range" min={0} max={10} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} aria-label={`${left} ke ${right}`}/><span>{right}</span></label>
}

export function BrandEditor({ brand, canEdit, onSaved, onDeleted }: { brand: Brand | null; canEdit: boolean; onSaved: (brand: Brand) => void; onDeleted: () => void }) {
  const [draft, setDraft] = useState<BrandInput>(() => inputOf(brand ?? EMPTY_BRAND))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [preview, setPreview] = useState<string>()
  const set = <K extends keyof BrandInput>(key: K, value: BrandInput[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const off = !canEdit || busy

  const save = async () => {
    setBusy(true)
    setMessage(undefined)
    const result = brand ? await send<Brand>('PUT', `/api/brands/${brand.id}`, { ...draft }) : await apiPost<Brand>('/api/brands', { ...draft })
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    setMessage({ ok: true, text: 'Tersimpan. Berlaku untuk instruksi dan konten berikutnya.' })
    onSaved(result.data)
  }
  const remove = async () => {
    if (!brand || !window.confirm(`Hapus brand ${brand.name}? Instruksi dan konten lama tetap ada, tapi tidak lagi memakai Panduan Brand ini.`)) return
    setBusy(true)
    const result = await send('DELETE', `/api/brands/${brand.id}`)
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: result.message })
    onDeleted()
  }
  const showPrompt = async () => {
    if (!brand) return
    try {
      const response = await apiFetch(`/api/brands/${brand.id}/prompt`)
      const data = await response.json().catch(() => undefined) as { prompt?: string; error?: string } | undefined
      setPreview(response.ok && data?.prompt ? data.prompt : describeFailure(response.status, data?.error))
    } catch {
      setPreview(describeFailure(undefined))
    }
  }

  const setClaim = (index: number, patch: Partial<Claim>) => set('claims', draft.claims.map((claim, i) => (i === index ? { ...claim, ...patch } : claim)))
  const setDoc = (index: number, patch: Partial<BrandInput['documents'][number]>) => set('documents', draft.documents.map((doc, i) => (i === index ? { ...doc, ...patch } : doc)))

  return <div className="brand-editor">
    <div className="brand-editor-head card">
      <div>
        <p className="eyebrow">{brand ? `KELENGKAPAN ${brand.completeness}%` : 'BRAND BARU'}</p>
        <h2>{draft.name || 'Brand tanpa nama'}</h2>
        {brand && brand.gaps.length > 0 && <p className="muted small-note">Belum lengkap: {brand.gaps.join(', ')}.</p>}
        {brand?.updatedAt && <p className="muted small-note">Terakhir diubah {brand.updatedBy ? `oleh ${brand.updatedBy} ` : ''}{formatRelative(brand.updatedAt)}.</p>}
        <p className="small-note muted">Dibaca agent setiap kali menulis atau mendesain untuk brand ini: dari Instruksi ke Naya dan Konten.</p>
      </div>
      {brand && <div className="brand-meter" role="img" aria-label={`Kelengkapan ${brand.completeness}%`}><span style={{ width: `${brand.completeness}%` }}/></div>}
      <div className="review-actions">
        {canEdit && <button type="button" className="primary-button" disabled={off || !draft.name.trim()} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</button>}
        {brand && <button type="button" className="secondary-button" onClick={showPrompt}>Pratinjau prompt AI</button>}
        {canEdit && brand && <button type="button" className="secondary-button bad" disabled={off} onClick={remove}>Hapus brand</button>}
      </div>
      {!canEdit && <p className="small-note">Hanya Owner, Admin, dan PM yang bisa mengubah Panduan Brand.</p>}
      {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      {preview && <details className="brand-preview" open><summary>Yang dibaca agent</summary><pre>{preview}</pre></details>}
    </div>

    <Section title="Identitas perusahaan">
      <div className="brand-grid">
        <label className="brand-field">Nama legal<input className="text-input" value={draft.legalName} disabled={off} maxLength={160} onChange={(event) => set('legalName', event.target.value)} placeholder="PT Digdaya Inovasi Gemilang"/></label>
        <label className="brand-field">Nama merek<input className="text-input" value={draft.name} disabled={off} maxLength={80} onChange={(event) => set('name', event.target.value)} placeholder="Digdaya" required/></label>
        <label className="brand-field wide">Tagline<input className="text-input" value={draft.tagline} disabled={off} maxLength={200} onChange={(event) => set('tagline', event.target.value)}/></label>
        <label className="brand-field wide">Positioning (1–2 kalimat)<textarea rows={3} value={draft.positioning} disabled={off} maxLength={1000} onChange={(event) => set('positioning', event.target.value)}/></label>
      </div>
      <label className="check-label"><input type="checkbox" checked={draft.isDefault} disabled={off} onChange={(event) => set('isDefault', event.target.checked)}/> Brand default (terpilih otomatis saat memberi instruksi)</label>
    </Section>

    <Section title="Gaya bahasa">
      <Slider left="Formal" right="Santai" value={draft.toneFormal} disabled={off} onChange={(value) => set('toneFormal', value)}/>
      <Slider left="Teknis" right="Awam" value={draft.toneTechnical} disabled={off} onChange={(value) => set('toneTechnical', value)}/>
      <Slider left="Hangat" right="Lugas" value={draft.toneWarm} disabled={off} onChange={(value) => set('toneWarm', value)}/>
      <div className="brand-grid">
        <label className="select-label">Bahasa default <select value={draft.language} disabled={off} onChange={(event) => set('language', event.target.value as BrandInput['language'])}><option value="id">Indonesia</option><option value="en">English</option></select></label>
        <label className="select-label">Sapaan ke klien <select value={draft.address} disabled={off} onChange={(event) => set('address', event.target.value as BrandInput['address'])}>{ADDRESSES.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      <label className="brand-field wide">Contoh tulisan yang disukai<textarea rows={4} value={draft.sampleWriting} disabled={off} maxLength={4000} onChange={(event) => set('sampleWriting', event.target.value)} placeholder="Tempel 1–3 paragraf email atau post yang mewakili suara brand ini"/></label>
    </Section>

    <Section title="Layanan & industri">
      <Tags label="Layanan" values={draft.services} disabled={off} placeholder="mis. Web Development" onChange={(next) => set('services', next)}/>
      <Tags label="Industri yang dilayani" values={draft.industries} disabled={off} placeholder="mis. FMCG" onChange={(next) => set('industries', next)}/>
    </Section>

    <Section title="Kata wajib & dilarang">
      <Tags label="Wajib" values={draft.requiredWords} disabled={off} placeholder="mis. Ajakan konsultasi di penutup" onChange={(next) => set('requiredWords', next)}/>
      <Tags label="Dilarang" values={draft.bannedWords} disabled={off} placeholder="mis. termurah" onChange={(next) => set('bannedWords', next)}/>
    </Section>

    <Section title="Klaim & angka yang boleh dipakai" badge={canEdit && <button type="button" className="secondary-button" disabled={off} onClick={() => set('claims', [...draft.claims, { claim: '', source: '', status: 'needs_proof' }])}>+ Klaim</button>}>
      {draft.claims.length === 0 ? <p className="muted small-note">Belum ada klaim. Tanpa daftar ini, agent tidak menulis angka, hasil, nama klien, atau testimoni.</p>
        : <div className="brand-claims">{draft.claims.map((claim, index) => <div key={index} className="brand-claim">
          <input className="text-input" value={claim.claim} disabled={off} maxLength={300} placeholder="Klaim, mis. 20.000+ pengguna" aria-label="Klaim" onChange={(event) => setClaim(index, { claim: event.target.value })}/>
          <input className="text-input" value={claim.source} disabled={off} maxLength={300} placeholder="Sumber bukti" aria-label="Sumber bukti" onChange={(event) => setClaim(index, { source: event.target.value })}/>
          <select value={claim.status} disabled={off} aria-label="Status klaim" onChange={(event) => setClaim(index, { status: event.target.value as ClaimStatus })}>{(Object.keys(CLAIM_STATUS) as ClaimStatus[]).map((status) => <option key={status} value={status}>{CLAIM_STATUS[status].label}</option>)}</select>
          {canEdit && <button type="button" className="secondary-button bad" disabled={off} aria-label="Hapus klaim" onClick={() => set('claims', draft.claims.filter((_, i) => i !== index))}>×</button>}
        </div>)}</div>}
      <p className="small-note muted">Agent hanya memakai klaim berstatus <b>Boleh dipakai</b>; yang butuh bukti tidak ditulis.</p>
    </Section>

    <Section title="Aset visual">
      <div className="brand-grid">
        <label className="brand-field">Font<input className="text-input" value={draft.fonts} disabled={off} maxLength={200} onChange={(event) => set('fonts', event.target.value)} placeholder="mis. Urbanist (judul & isi)"/></label>
        <label className="brand-field">Link logo<input className="text-input" type="url" value={draft.logoUrl} disabled={off} maxLength={1000} onChange={(event) => set('logoUrl', event.target.value)} placeholder="https://…/logo.svg"/></label>
      </div>
      <div className="brand-tags">
        <span className="field-label">Warna (utama dulu)</span>
        <div className="brand-tag-list">{draft.colors.map((color, index) => <span key={`${color}-${index}`} className="brand-swatch"><input type="color" value={color} disabled={off} aria-label={`Warna ${index + 1}`} onChange={(event) => set('colors', draft.colors.map((item, i) => (i === index ? event.target.value.toUpperCase() : item)))}/><code>{color}</code>{!off && <button type="button" aria-label={`Hapus ${color}`} onClick={() => set('colors', draft.colors.filter((_, i) => i !== index))}>×</button>}</span>)}
          {!off && draft.colors.length < 12 && <button type="button" className="secondary-button" onClick={() => set('colors', [...draft.colors, '#1F6FEB'])}>+ Warna</button>}</div>
      </div>
      <label className="brand-field wide">Catatan visual<textarea rows={3} value={draft.visualNotes} disabled={off} maxLength={2000} onChange={(event) => set('visualNotes', event.target.value)} placeholder="mis. banyak ruang kosong, ilustrasi garis, hindari foto stok"/></label>
    </Section>

    <Section title="Legal & portofolio" badge={canEdit && <button type="button" className="secondary-button" disabled={off} onClick={() => set('documents', [...draft.documents, { label: '', url: '' }])}>+ Dokumen</button>}>
      {draft.documents.length === 0 ? <p className="muted small-note">Company profile, NIB & akta, NPWP, studi kasus yang boleh dipublikasi: tempel link-nya (Drive, Figma, website).</p>
        : <div className="brand-claims">{draft.documents.map((doc, index) => <div key={index} className="brand-doc">
          <input className="text-input" value={doc.label} disabled={off} maxLength={120} placeholder="mis. Company profile v2025" aria-label="Nama dokumen" onChange={(event) => setDoc(index, { label: event.target.value })}/>
          <input className="text-input" type="url" value={doc.url} disabled={off} maxLength={1000} placeholder="https://…" aria-label="Link dokumen" onChange={(event) => setDoc(index, { url: event.target.value })}/>
          {canEdit && <button type="button" className="secondary-button bad" disabled={off} aria-label="Hapus dokumen" onClick={() => set('documents', draft.documents.filter((_, i) => i !== index))}>×</button>}
        </div>)}</div>}
    </Section>
  </div>
}

