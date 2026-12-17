import { CircleAlert, RefreshCw, Search, X } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { formatTime } from '../../format.ts'
import { Button, IconButton } from './button.tsx'
import { CARD_ICON, CONTROL_ICON } from './icon.ts'
import { Input } from './input.tsx'
import { Tooltip } from './tooltip.tsx'

/** The search field of a page toolbar; `shortcut` names "/" in the field (the page binds the key). */
export interface PageSearch {
  id: string
  value: string
  onChange: (value: string) => void
  /** Accessible name, e.g. "Cari agent". */
  label: string
  placeholder: string
  inputRef?: RefObject<HTMLInputElement | null>
  shortcut?: boolean
}

/** Freshness of the page's data: a quiet refresh icon, or a warning button while the data is stale. */
export interface PageSync {
  fetchedAt?: string
  stale: boolean
  busy: boolean
  onRefresh: () => void
  /** What is refreshed, in the button's name ("Segarkan Agent"). */
  scope: string
}

/**
 * The one-row toolbar of the non-board pages (Fase 5: Agent, Konten, Job Analyzer), on the control scale
 * of BoardToolbar (32px tall, 6px corners; 44px on phones) without its board switcher and "Instruksi Baru".
 * Left: `leading` (tabs, a select), search, `filter` (a FilterPopover). Right: refresh/stale, `actions`.
 * `chips` (ActiveFilterChips) go on a row below; an empty row takes no space. The h1 is visually hidden:
 * the page name is the breadcrumb in the top bar, as on Papan Tugas and Tugas Saya. Without `heading` no h1
 * is rendered (a page with tabs, Job Analyzer, keeps its one h1 above the tabs).
 */
export function PageToolbar({ heading, leading, search, filter, sync, actions, chips }: {
  heading?: string
  leading?: ReactNode
  search?: PageSearch
  filter?: ReactNode
  sync?: PageSync
  actions?: ReactNode
  chips?: ReactNode
}) {
  const refresh = () => { if (sync && !sync.busy) sync.onRefresh() }
  const clear = () => { search?.onChange(''); search?.inputRef?.current?.focus() }
  const spin = sync?.busy ? 'ny-spin' : undefined
  const when = sync?.fetchedAt ? <>Diperbarui <span className="ny-num">{formatTime(sync.fetchedAt)}</span></> : null
  return <div className="ny-pagebar-wrap">
    <div className="ny-pagebar">
      {heading && <h1 className="ny-sr-only">{heading}</h1>}
      <div className="ny-pagebar-start">
        {leading}
        {search && <div className="ny-pagebar-search" role="search">
          <label className="ny-sr-only" htmlFor={search.id}>{search.label}</label>
          <Input id={search.id} ref={search.inputRef} wrapperClassName="ny-pagebar-search-field" type="search" value={search.value}
            onChange={(event) => search.onChange(event.target.value)} placeholder={search.placeholder} autoComplete="off"
            leading={<Search {...CONTROL_ICON}/>}
            trailing={search.value
              ? <button type="button" className="ny-input-clear" onClick={clear} aria-label="Hapus pencarian"><X {...CARD_ICON}/></button>
              : search.shortcut ? <kbd className="ny-kbd ny-pagebar-kbd" aria-hidden="true">/</kbd> : undefined}/>
        </div>}
        {filter}
      </div>
      {(sync || actions) && <div className="ny-pagebar-end">
        {sync && (sync.stale
          ? <Tooltip content={`Muat ulang ${sync.scope} sekarang`}>
            <Button variant="warning" className="ny-pagebar-refresh" data-state="stale" onClick={refresh} aria-busy={sync.busy || undefined}
              icon={sync.busy ? <RefreshCw {...CONTROL_ICON} className={spin}/> : <CircleAlert {...CONTROL_ICON}/>}>
              {sync.busy ? 'Menyegarkan…' : <>{when && <span className="ny-refresh-when">{when} · </span>}<span className="ny-refresh-action">Segarkan</span></>}
            </Button>
          </Tooltip>
          : <Tooltip content={when ? <>{when} · Segarkan</> : 'Segarkan'}>
            <IconButton variant="outline" className="ny-pagebar-refresh-icon" onClick={refresh} aria-busy={sync.busy || undefined} label={sync.busy ? `Menyegarkan ${sync.scope}` : `Segarkan ${sync.scope}`}>
              <RefreshCw {...CONTROL_ICON} className={spin}/>
            </IconButton>
          </Tooltip>)}
        {actions}
      </div>}
    </div>
    {chips && <div className="ny-pagebar-meta">{chips}</div>}
  </div>
}
