import { Check, CircleAlert, Plus, RefreshCw, Search, UserRound, X } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { Button, CARD_ICON, CONTROL_ICON, IconButton, Input, Select, Tooltip } from '../../components/ny-ui/index.ts'
import { formatTime } from '../../format.ts'
import type { BoardOption } from './board-model.ts'

/**
 * The one-row board toolbar (§4.3), also on Tugas Saya (§5.1: no "PIC Saya" there, the whole page is mine). Left: board switcher, search ("/"), the filter popover ("F"),
 * "PIC Saya". Right: refresh, "Instruksi Baru" ("N"). Below 768px CSS re-orders it into two rows
 * (board · Filter · refresh, then search · PIC Saya; "Instruksi Baru" is the FAB). Every control is on the control scale (32px tall,
 * 6px corners; 44px on phones) with 16px lucide icons, so nothing in the row is a pill. The page title
 * lives in the top bar breadcrumb, and freshness in its sync indicator: the "Diperbarui … · Segarkan"
 * button shows only when the data is stale; otherwise refresh is a single icon button. Shortcuts are
 * named in tooltips, not in a legend. Role-gated parts come in as optional props.
 */
export function BoardToolbar({ heading = 'Papan Tugas', scope = 'papan', searchId = 'ny-board-search', boards, board, onBoard, sync, query, onQuery, searchRef, filter, mine, onInstruct }: {
  /** The page's (visually hidden) h1: "Papan Tugas" or "Tugas Saya". */
  heading?: string
  /** What the refresh button refreshes, in its name and tooltip ("Segarkan papan", "Segarkan Tugas Saya"). */
  scope?: string
  searchId?: string
  boards: BoardOption[]
  board: string
  onBoard: (slug: string) => void
  sync?: { fetchedAt: string; stale: boolean; busy: boolean; onRefresh: () => void }
  query: string
  onQuery: (query: string) => void
  searchRef: RefObject<HTMLInputElement | null>
  filter: ReactNode
  mine?: { pressed: boolean; onToggle: () => void }
  onInstruct?: () => void
}) {
  const refresh = () => { if (sync && !sync.busy) sync.onRefresh() }
  const clear = () => { onQuery(''); searchRef.current?.focus() }
  const boardOptionsList = [
    { value: 'all', label: 'Semua board', textValue: 'Semua board' },
    ...boards.map((item) => {
      const text = `${item.name} · ${item.count}${item.current ? ' (aktif)' : ''}`
      return { value: item.slug, textValue: text, label: <>{item.name} <span className="ny-num">· {item.count}</span>{item.current ? ' (aktif)' : ''}</> }
    }),
  ]
  const spin = sync?.busy ? 'ny-spin' : undefined
  return <div className="ny-board-bar">
    {/* The visible title is the breadcrumb in the top bar; the page still needs its heading. */}
    <h1 className="ny-sr-only">{heading}</h1>
    <div className="ny-board-bar-start">
      {boards.length > 1 && <Select value={board} onValueChange={onBoard} options={boardOptionsList} label="Board" className="ny-board-select"/>}
      <div className="ny-search" role="search">
        <label className="ny-sr-only" htmlFor={searchId}>Cari tugas</label>
        <Input id={searchId} ref={searchRef} wrapperClassName="ny-search-field" className="ny-search-input" type="search" value={query} onChange={(event) => onQuery(event.target.value)}
          placeholder="Cari judul…" title="Cari judul atau #ID (/)" autoComplete="off"
          leading={<Search {...CONTROL_ICON}/>}
          trailing={query
            ? <button type="button" className="ny-input-clear" onClick={clear} aria-label="Hapus pencarian"><X {...CARD_ICON}/></button>
            : <kbd className="ny-kbd ny-search-kbd" aria-hidden="true">/</kbd>}/>
      </div>
      {filter}
      {mine && <Button className="ny-toggle" pressed={mine.pressed} onClick={mine.onToggle}
        icon={mine.pressed ? <Check {...CONTROL_ICON}/> : <UserRound {...CONTROL_ICON}/>}>PIC Saya</Button>}
    </div>
    <div className="ny-board-bar-end">
      {sync && (sync.stale
        ? <Tooltip content={`Muat ulang ${scope} sekarang`}>
          <Button variant="warning" className="ny-refresh" data-state="stale" onClick={refresh} aria-busy={sync.busy || undefined}
            icon={sync.busy ? <RefreshCw {...CONTROL_ICON} className={spin}/> : <CircleAlert {...CONTROL_ICON}/>}>
            {sync.busy ? 'Menyegarkan…' : <><span className="ny-refresh-when">Diperbarui <span className="ny-num">{formatTime(sync.fetchedAt)}</span> · </span><span className="ny-refresh-action">Segarkan</span></>}
          </Button>
        </Tooltip>
        : <Tooltip content={<>Diperbarui <span className="ny-num">{formatTime(sync.fetchedAt)}</span> · Segarkan</>}>
          <IconButton variant="outline" className="ny-refresh-icon" onClick={refresh} aria-busy={sync.busy || undefined} label={sync.busy ? `Menyegarkan ${scope}` : `Segarkan ${scope}`}>
            <RefreshCw {...CONTROL_ICON} className={spin}/>
          </IconButton>
        </Tooltip>)}
      {onInstruct && <Tooltip content="Instruksi baru (N)">
        <Button variant="primary" className="ny-board-new" onClick={onInstruct} icon={<Plus {...CONTROL_ICON}/>}>Instruksi Baru</Button>
      </Tooltip>}
    </div>
  </div>
}
