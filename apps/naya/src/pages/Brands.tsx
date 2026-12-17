import { Plus, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Badge, Button, CONTROL_ICON, ConfirmDialog, PageToolbar, Select, Skeleton } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { COMPACT, useMediaQuery } from '../design/use-media-query.ts'
import { BrandEditor } from './brands/BrandEditor.tsx'
import { DEFAULT_LABEL, PAGE, SAVED_TEXT } from './brands/brand-labels.ts'
import { useBrands, type Brand } from './brands/brand-model.ts'
import { brandOptionLabel, currentBrand, mergeBrands, NEW, percent, remember, type Selection } from './brands/brand-page-model.ts'
import { BRAND_LIMITS } from './brands/brand-validation.ts'

// Panduan Brand (Owner, Admin and PM; guard see.brands, edit when the API says canEdit; Fase 6A,
// NAYA_REDESIGN_RULES.md §5.5 + R-F6): the brands the AI team writes and designs for. Pick one in "Instruksi ke
// Naya" or Konten and the agents work in its voice, words and visual style. Desktop: a sticky rail of brands
// beside one scrolling editor (max 780px); below 1024px the rail becomes a brand picker above the editor.
// Unsaved changes are never dropped silently: switching brands asks first, and the browser asks before leaving.

const NEW_VALUE = '__new'

function RailSkeleton() {
  return <div className="ny-brand-rail" aria-hidden="true">
    <div className="ny-brand-rail-head"><Skeleton width="64px" height={14}/></div>
    <div className="ny-brand-list">{[72, 56, 64, 48].map((width) => <span key={width} className="ny-brand-item ny-brand-item--skeleton">
      <Skeleton width={`${width}%`} height={14}/><Skeleton width="40%" height={10}/>
    </span>)}</div>
  </div>
}

function EditorSkeleton() {
  return <div className="ny-brand-editor" aria-hidden="true">
    <div className="ny-brand-head"><Skeleton width="45%" height={22}/><Skeleton width="100%" height={8}/><Skeleton width="70%" height={12}/></div>
    {[0, 1].map((at) => <div key={at} className="ny-brand-section">
      <Skeleton width="38%" height={16}/>
      <div className="ny-form-grid ny-brand-grid"><Skeleton width="100%" height={32}/><Skeleton width="100%" height={32}/></div>
      <Skeleton width="100%" height={at === 0 ? 72 : 32}/>
    </div>)}
  </div>
}

export function Brands() {
  const request = useBrands()
  const compact = useMediaQuery(COMPACT)
  const [selected, setSelected] = useState<Selection>()
  const [saved, setSaved] = useState<Brand[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const [switchTo, setSwitchTo] = useState<{ to: Selection }>()
  const [notice, setNotice] = useState<string>()
  const [manual, setManual] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const ready = request.status === 'ready'
  const brands = ready ? mergeBrands(request.data.brands, saved, removed) : []
  const canEdit = ready && request.data.canEdit
  const creating = selected === NEW
  const current = currentBrand(brands, selected)
  const stale = ready && Boolean(request.stale)
  const full = brands.length >= BRAND_LIMITS.brands

  // The browser asks before the tab closes or reloads while the form holds unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const refreshNow = () => { setManual(true); request.refresh() }
  useEffect(() => {
    if (!manual || request.refreshing) return
    setManual(false)
    setAnnouncement(request.status !== 'ready' || request.stale ? 'Gagal memuat ulang daftar brand.' : 'Daftar brand diperbarui.')
  }, [manual, request])

  const onDirtyChange = useCallback((next: boolean) => {
    setDirty(next)
    if (next) setNotice(undefined)
  }, [])
  const go = (to: Selection) => {
    setSelected(to)
    setNotice(undefined)
    setSwitchTo(undefined)
  }
  /** Open another brand (or a new one); with unsaved changes, ask first. */
  const choose = (to: Selection) => {
    const same = to === NEW ? creating : !creating && to === current?.id
    if (same) return
    if (dirty) setSwitchTo({ to })
    else go(to)
  }
  const onSaved = (brand: Brand) => {
    setSaved((list) => remember(list, brand))
    setRemoved((list) => list.filter((id) => id !== brand.id))
    setSelected(brand.id)
    setNotice(SAVED_TEXT)
    setAnnouncement(SAVED_TEXT)
    // Saving a default clears the flag on the others, so the whole list is read again.
    request.refresh()
  }
  const onDeleted = (id: string) => {
    const name = brands.find((brand) => brand.id === id)?.name
    setRemoved((list) => [...list, id])
    setSaved((list) => list.filter((brand) => brand.id !== id))
    setSelected(undefined)
    setNotice(undefined)
    setAnnouncement(name ? `Brand ${name} dihapus.` : 'Brand dihapus.')
    request.refresh()
  }

  const retry = <Button onClick={refreshNow} disabled={manual && request.refreshing} icon={<RefreshCw {...CONTROL_ICON} className={manual && request.refreshing ? 'ny-spin' : undefined}/>}>Coba lagi</Button>
  const editorKey = creating ? 'new' : current?.id ?? 'none'

  let body
  if (request.status === 'pending') {
    body = <div className="ny-brand-layout" aria-busy="true">
      {compact ? <div className="ny-brand-picker" aria-hidden="true"><Skeleton width="100%" height={32}/></div> : <RailSkeleton/>}
      <EditorSkeleton/>
    </div>
  } else if (request.status === 'failed') {
    body = <StatePanel title="Panduan Brand belum bisa dimuat" tone="danger" alert action={retry}>{request.message || 'API daily tidak bisa dihubungi.'}</StatePanel>
  } else if (brands.length === 0 && !creating) {
    body = canEdit
      ? <StatePanel title="Belum ada brand" action={<Button variant="primary" icon={<Plus {...CONTROL_ICON}/>} onClick={() => go(NEW)}>Buat brand pertama</Button>}>
        Panduan Brand berisi suara, klaim, dan aset visual yang dipakai semua agent. Setelah dibuat, pilih brandnya saat memberi instruksi ke Naya atau membuat konten, dan hasilnya mengikuti gaya brand itu.
      </StatePanel>
      : <StatePanel title="Belum ada brand">Owner, Admin, atau PM menambahkan brand di halaman ini.</StatePanel>
  } else {
    const picker = compact
      ? <div className="ny-brand-picker">
        <span className="ny-label" id="ny-brand-picker-label">Brand <span className="ny-hint-inline ny-num">({brands.length})</span></span>
        <Select className="ny-field-select" label="Pilih brand" value={creating ? NEW_VALUE : current?.id ?? NEW_VALUE}
          onValueChange={(value) => choose(value === NEW_VALUE ? NEW : value)}
          options={[
            ...(creating ? [{ value: NEW_VALUE, label: 'Brand baru (belum disimpan)', textValue: 'Brand baru' }] : []),
            ...brands.map((brand) => {
              const name = brandOptionLabel(brand)
              return { value: brand.id, label: `${name} · ${percent(brand.completeness)}% lengkap`, textValue: name }
            }),
          ]}/>
      </div>
      : <nav className="ny-brand-rail" aria-label="Daftar brand">
        <div className="ny-brand-rail-head"><h2 className="ny-brand-rail-title">Brand</h2><span className="ny-hint ny-num">{brands.length}</span></div>
        <ul className="ny-brand-list">
          {creating && <li><button type="button" className="ny-brand-item" aria-current="true" data-new="">
            <span className="ny-brand-item-top"><span className="ny-brand-item-name">Brand baru</span></span>
            <span className="ny-brand-item-meta">Belum disimpan</span>
          </button></li>}
          {brands.map((brand) => {
            const active = !creating && current?.id === brand.id
            const score = percent(brand.completeness)
            return <li key={brand.id}><button type="button" className="ny-brand-item" aria-current={active ? 'true' : undefined} onClick={() => choose(brand.id)}>
              <span className="ny-brand-item-top">
                <span className="ny-brand-item-name" title={brand.name}>{brand.name}</span>
                {brand.isDefault && <Badge tone="success">{DEFAULT_LABEL}</Badge>}
              </span>
              <span className="ny-brand-item-meta">
                <span className="ny-brand-mini-meter" aria-hidden="true"><span style={{ width: `${score}%` }}/></span>
                <span className="ny-num">{score}% lengkap</span>
              </span>
            </button></li>
          })}
        </ul>
      </nav>
    body = <div className="ny-brand-layout">
      {picker}
      <BrandEditor key={editorKey} brand={creating ? null : current} canEdit={canEdit} notice={notice} onSaved={onSaved} onDeleted={onDeleted}
        onDirtyChange={onDirtyChange} onCancelNew={() => choose(brands[0]?.id)}/>
    </div>
  }

  const leaving = current && !creating ? current.name : 'brand baru'
  return <div className="ny-page ny-page--brands">
    <p className="ny-sr-only" role="status" aria-live="polite">{request.status === 'pending' ? 'Memuat Panduan Brand…' : announcement}</p>
    <PageToolbar heading={PAGE}
      sync={request.status === 'pending' ? undefined : { stale, busy: manual && request.refreshing, onRefresh: refreshNow, scope: PAGE }}
      actions={canEdit && <Button variant="primary" icon={<Plus {...CONTROL_ICON}/>} onClick={() => choose(NEW)} disabled={creating || full}
        title={full ? `Maksimal ${BRAND_LIMITS.brands} brand per workspace.` : undefined}>Brand baru</Button>}/>

    {stale && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang daftar brand. Menampilkan data terakhir.</span>
      <button type="button" className="ny-link-button" onClick={refreshNow}>Coba lagi</button>
    </div>}

    {body}

    {switchTo && <ConfirmDialog title="Buang perubahan?" tone="danger" confirmLabel="Buang perubahan" cancelLabel="Kembali ke form"
      description={`Perubahan pada ${leaving} belum disimpan. ${switchTo.to === NEW ? 'Buat brand baru' : 'Pindah brand'} dan buang perubahan itu?`}
      onConfirm={() => go(switchTo.to)} onCancel={() => setSwitchTo(undefined)}/>}
  </div>
}
