import { useState } from 'react'
import { EmptyState, LoadingState, PageTitle } from '../ui.tsx'
import { BrandEditor } from './brands/BrandEditor.tsx'
import { useBrands, type Brand } from './brands/brand-model.ts'

// Brand Bible (Owner, Admin and PM edit; Manager reads): the brands the AI team writes and designs for.
// Pick one in "Instruksi ke Naya" or Konten and the agents work in its voice, words and visual style.

export function Brands() {
  const request = useBrands()
  const [selected, setSelected] = useState<string | 'new'>()
  const brands = request.status === 'ready' ? request.data.brands : []
  const canEdit = request.status === 'ready' && request.data.canEdit
  const current = selected === 'new' ? null : brands.find((brand) => brand.id === selected) ?? brands[0] ?? null
  const creating = selected === 'new' || (request.status === 'ready' && brands.length === 0 && canEdit)

  // Saving a default clears the flag on the others, so the whole list is read again.
  const onSaved = (brand: Brand) => {
    setSelected(brand.id)
    request.refresh()
  }
  const onDeleted = () => {
    setSelected(undefined)
    request.refresh()
  }

  return <>
    <PageTitle eyebrow="PENGATURAN" title="Panduan Brand">Suara, klaim, dan aset tiap brand yang dipakai semua agent. Pilih brand saat memberi instruksi ke Naya atau membuat konten, dan hasilnya langsung mengikuti gaya brand itu.</PageTitle>
    {request.status === 'pending' && <LoadingState message="Memuat brand…"/>}
    {request.status === 'failed' && <p className="form-error" role="alert">{request.message}</p>}
    {request.status === 'ready' && <div className="brand-layout">
      <nav className="card brand-list" aria-label="Daftar brand">
        <p className="eyebrow">BRAND · {brands.length}</p>
        {brands.map((brand) => <button key={brand.id} type="button" className={`brand-list-item${!creating && current?.id === brand.id ? ' active' : ''}`} aria-current={!creating && current?.id === brand.id ? 'true' : undefined} onClick={() => setSelected(brand.id)}>
          <span><b>{brand.name}</b>{brand.isDefault && <small> · default</small>}</span>
          <small>{brand.completeness}% lengkap</small>
        </button>)}
        {canEdit && <button type="button" className="secondary-button" onClick={() => setSelected('new')}>+ Brand baru</button>}
        {!canEdit && brands.length === 0 && <EmptyState title="Belum ada brand">Owner, Admin, atau PM menambahkan brand di halaman ini.</EmptyState>}
      </nav>
      {creating ? <BrandEditor key="new" brand={null} canEdit={canEdit} onSaved={onSaved} onDeleted={onDeleted}/>
        : current && <BrandEditor key={`${current.id}-${current.updatedAt ?? ''}`} brand={current} canEdit={canEdit} onSaved={onSaved} onDeleted={onDeleted}/>}
    </div>}
  </>
}
