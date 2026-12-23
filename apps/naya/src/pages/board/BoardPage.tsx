import { Plus, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useAgentName } from '../../agent-name.ts'
import { useMe } from '../../access.ts'
import { formatTime, teamLabel } from '../../format.ts'
import { usePeople } from '../../people.ts'
import { STAGES } from '../../pipeline.ts'
import { usePolling } from '../../polling.ts'
import type { CardSummary, Task, TaskBoardSnapshot } from '../../types.ts'
import { Button, CONTROL_ICON, ICON_STROKE } from '../../components/ny-ui/index.ts'
import { focusBack, markFocusRestore } from '../../components/ny-ui/focus-restore.ts'
import { SkeletonCard, StatePanel } from '../../design/ny-ui.tsx'
import { useHotkeys } from '../../design/use-hotkeys.ts'
import { PHONE, REDUCED_MOTION, useMediaQuery } from '../../design/use-media-query.ts'
import { useRovingGrid } from '../../design/use-roving-grid.ts'
import { ActiveFilterChips } from './ActiveFilterChips.tsx'
import { ArchiveColumn, ArchivedCard } from './ArchiveColumn.tsx'
import { ARCHIVE_COLUMN, archiveCount, archiveView, deleteDoneText, keyAfterDelete, readArchiveOpen, writeArchiveOpen, type ArchiveBoard } from './archive-model.ts'
import { BoardColumn } from './BoardColumn.tsx'
import { BoardToolbar } from './BoardToolbar.tsx'
import { FilterPopover } from './FilterPopover.tsx'
import { TaskDetailDrawer } from './detail/TaskDetailDrawer.tsx'
import { InstructionModal } from './InstructionModal.tsx'
import { TaskCard } from './TaskCard.tsx'
import { useArchived } from './use-archived.ts'
import {
  boardOptions, boardView, columnCounter, columnDomId, DEFAULT_FILTERS, defaultTab, filterChips, NO_PIC, picOptions, resetFilters,
  statusOptions, summaryIndex, summaryOf, TAB_LABEL, tabDomId, taskKey, toggle, viewerOf, type BoardFilters,
} from './board-model.ts'

const NO_CARDS: CardSummary[] = []
/** Selesai: a done card deleted from the drawer leaves focus here. */
const DONE_STAGE = STAGES.find((stage) => stage.statuses.includes('done'))?.id ?? 'done'

/**
 * Papan Tugas (NAYA_REDESIGN_RULES.md §4): four flow columns of Hermes cards with their human side, then Arsip
 * (folded by default, its cards loaded only once it is opened; ArchiveColumn).
 * Cards move on their own (AI progress and review decisions): no drag and drop, no manual status.
 * The detail is the TaskDetailDrawer (a right slide-over, §4.6); the legacy dialog stays only for the Kantor overlay (G-01).
 * Keyboard shortcuts ("/", "F", "N") stay active; they are named in tooltips, not in a legend.
 */
export function BoardPage() {
  const me = useMe()
  const snapshot = usePolling<TaskBoardSnapshot>('/api/tasks', 10_000)
  const cards = usePolling<CardSummary[]>('/api/cards', 15_000)
  const people = usePeople()
  const agentName = useAgentName()
  const phone = useMediaQuery(PHONE)
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [instructing, setInstructing] = useState(false)
  const [openTask, setOpenTask] = useState<Task>()
  const [tab, setTab] = useState<number>()
  const [announcement, setAnnouncement] = useState('')
  const [manualRefresh, setManualRefresh] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(readArchiveOpen)
  const [archiveReload, setArchiveReload] = useState(0)
  // What a deleted card leaves behind on the board (the drawer has closed): "Kartu … dihapus permanen."
  const [boardNotice, setBoardNotice] = useState<string>()
  const archived = useArchived(archiveOpen, archiveReload)
  const archiveToggle = useRef<HTMLButtonElement>(null)
  // The card shown in the drawer was deleted: focus goes to the column it left instead of a card that is gone.
  // Arsip's toggle for an archived card; Selesai for a done one (the card next to it there, else the heading).
  const deleted = useRef<{ from: 'archived' } | { from: 'done'; next?: string }>(undefined)
  const trigger = useRef<HTMLElement | null>(null)
  const triggerKey = useRef<string>(undefined)
  const searchRef = useRef<HTMLInputElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  const data = snapshot.status === 'ready' ? snapshot.data : undefined
  const source = data?.tasks
  const all = source?.data ?? []
  const boards = data?.boards ?? []
  const multiBoard = boards.length > 1
  const index = summaryIndex(cards.status === 'ready' ? cards.data : NO_CARDS)
  const canInstruct = Boolean(me?.can.instruct)
  // Without the "allTasks" view the API sends only the cards this person may open (G-09: never re-filter here).
  const own = me ? !me.can.see.allTasks : false
  const employeeId = me?.user.employeeId ?? null
  const canMine = canInstruct && Boolean(employeeId)
  const viewer = viewerOf(employeeId, people)
  const view = boardView(all, index, filters, viewer)
  const scoped = all.filter((task) => filters.board === 'all' || (task.board ?? 'default') === filters.board)
  const pics = picOptions(scoped, index, people, Boolean(me && (me.can.see.allTasks || me.user.lead)))
  const statuses = statusOptions(scoped)
  const picLabel = (value: string) => pics.find((option) => option.value === value)?.label ?? (value === NO_PIC ? 'Tanpa PIC' : value.startsWith('group:') ? teamLabel(value.slice(6) as 'design' | 'development') : value)
  const chips = filterChips(filters, picLabel)
  const archivedCount = archiveCount(boards as ArchiveBoard[], filters.board)
  const archive = archiveView(archived.cards, filters, archivedCount, archived.state.status === 'ready')
  // Folded with an unknown counter: the loaded list (if any) still says how many.
  const archiveShown = archivedCount ?? (archived.state.status === 'ready' ? archive.total : undefined)
  const ready = source?.availability === 'available' && all.length > 0
  const selectedTab = tab ?? defaultTab(view.columns)
  const grid = useRovingGrid([...view.columns.map((column, at) => (phone && at !== selectedTab ? [] : column.tasks.map(taskKey))), archiveOpen ? archive.tasks.map(taskKey) : []])

  const applyFilters = (next: BoardFilters) => {
    setFilters(next)
    setAnnouncement(`${boardView(all, index, next, viewer).shown} kartu ditampilkan.`)
  }
  const refreshAll = () => { snapshot.refresh(); cards.refresh(); setArchiveReload((value) => value + 1) }
  // Opening or folding swaps the control (strip ↔ header button): focus follows it instead of falling to the page,
  // quietly (no tooltip lights up over the first archived card; G-59).
  const refocusToggle = useRef(false)
  const toggleArchive = (open: boolean) => { refocusToggle.current = true; setArchiveOpen(open); writeArchiveOpen(open) }
  useEffect(() => {
    if (!refocusToggle.current) return
    refocusToggle.current = false
    markFocusRestore()
    focusBack(archiveToggle.current)
  }, [archiveOpen])
  // The notice of a deletion stays a few seconds (it is also said to screen readers).
  useEffect(() => {
    if (!boardNotice) return
    const timer = setTimeout(() => setBoardNotice(undefined), 8_000)
    return () => clearTimeout(timer)
  }, [boardNotice])
  const refreshNow = () => { setManualRefresh(true); refreshAll() }
  // Say how a refresh the person asked for went, once it has.
  useEffect(() => {
    if (!manualRefresh || snapshot.refreshing) return
    setManualRefresh(false)
    setAnnouncement(snapshot.status === 'ready' && !snapshot.stale ? `Papan diperbarui ${formatTime(snapshot.data.fetchedAt)}.` : 'Gagal memuat ulang papan.')
  }, [manualRefresh, snapshot])

  useHotkeys({
    '/': () => searchRef.current?.focus(),
    f: () => setFilterOpen((open) => !open),
    ...(canInstruct ? { n: () => setInstructing(true) } : {}),
  })

  const openCard = (task: Task, element: HTMLElement) => { trigger.current = element; triggerKey.current = taskKey(task); deleted.current = undefined; setOpenTask(task) }
  const closeCard = () => setOpenTask(undefined)
  const onDeleted = (task: Task) => {
    if (task.status === 'archived') deleted.current = { from: 'archived' }
    else {
      const at = view.columns.findIndex((column) => column.id === DONE_STAGE)
      deleted.current = { from: 'done', next: keyAfterDelete((view.columns[at]?.tasks ?? []).map(taskKey), taskKey(task)) }
      // On phones only the selected tab's column shows: Selesai comes forward so its card (or heading) can hold focus.
      if (phone && at >= 0) setTab(at)
    }
    if (task.id) archived.drop(task.board, task.id)
    setOpenTask(undefined)
    setBoardNotice(deleteDoneText(task.title))
    setAnnouncement(deleteDoneText(task.title))
    refreshAll()
  }
  // Focus goes back to the card that opened the drawer (Escape, the X or the backdrop), even when a refresh
  // has drawn that card again as a new element, and wherever the person went on inside the drawer.
  const cardWith = (key: string | undefined) => (key ? [...document.querySelectorAll<HTMLElement>('.ny-card[data-task-key]')].find((element) => element.dataset.taskKey === key) : undefined)
  const cardToFocus = () => {
    const gone = deleted.current
    if (gone?.from === 'done') return cardWith(gone.next) ?? document.getElementById(`${columnDomId(DONE_STAGE)}-title`)
    return (gone ? archiveToggle.current : undefined) ?? cardWith(triggerKey.current) ?? trigger.current
  }
  // The open card follows the list as it refreshes (the board's, else Arsip's: archiving or restoring moves it
  // between them); one neither has (a related card) stays as it was opened.
  const known = (key: string) => all.find((task) => taskKey(task) === key) ?? archived.cards.find((task) => taskKey(task) === key)
  const shownTask = openTask && (known(taskKey(openTask)) ?? openTask)
  const openRelated = (id: string) => setOpenTask([...all, ...archived.cards].find((task) => task.id === id && task.board === openTask?.board) ?? { id, title: id, status: 'unknown', ...(openTask?.board ? { board: openTask.board } : {}) })
  const selectTab = (next: number) => { setTab(next); tabs.current[next]?.focus() }
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = STAGES.length - 1
    const next = event.key === 'ArrowRight' ? (selectedTab === last ? 0 : selectedTab + 1) : event.key === 'ArrowLeft' ? (selectedTab === 0 ? last : selectedTab - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null
    if (next === null) return
    event.preventDefault()
    selectTab(next)
  }
  // On phones only one column shows: Left/Right on a card switch the tab (§6.3).
  const onCardKeyDown = (event: KeyboardEvent<HTMLElement>, key: string) => {
    if (phone && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { onTabKeyDown(event as KeyboardEvent<HTMLButtonElement>); return }
    grid.onKeyDown(event, key)
  }
  const jumpTo = (id: string) => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.(REDUCED_MOTION).matches
    document.getElementById(columnDomId(id))?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest', inline: 'start' })
  }

  const live = snapshot.status === 'pending' ? 'Memuat papan tugas…' : announcement
  const emptyText = own
    ? 'Belum ada kartu yang ditugaskan kepada Anda. Saat AI menyerahkan hasil kerja ke Anda, kartunya muncul di sini dan di Tugas Saya.'
    : `${multiBoard ? `Tidak ada tugas terbuka di ${boards.length} board Kanban.` : 'Kanban Hermes masih kosong.'} ${canInstruct ? 'Mulai dengan tombol "Instruksi Baru".' : 'Tugas baru dibuat oleh Owner, Admin, atau PM.'}`

  const archiveColumn = <ArchiveColumn open={archiveOpen} count={archiveShown} column={archive} filtered={archive.filtered} phone={phone}
    loading={archived.state.status === 'pending'} failed={archived.failed} onOpenChange={toggleArchive} onRetry={archived.reload}
    onResetFilters={() => applyFilters(resetFilters(filters))} toggleRef={archiveToggle}>
    {archive.tasks.map((task) => {
      const key = taskKey(task)
      return <li key={key} className="ny-col-item"><ArchivedCard task={task} board={multiBoard ? task.board ?? 'default' : null} tabIndex={grid.activeKey === key ? 0 : -1}
        cardRef={grid.register(key)} onOpen={openCard} onKeyDown={(event) => grid.onKeyDown(event, key)} onFocus={() => grid.onFocus(key)}/></li>
    })}
  </ArchiveColumn>

  let body
  if (snapshot.status === 'pending') {
    body = <section className="ny-board" data-archive={archiveOpen ? 'open' : 'folded'} aria-label="Papan Tugas" aria-busy="true">{STAGES.map((stage) => <div key={stage.id} className="ny-col" data-stage={stage.id}>
      <div className="ny-col-head"><span className="ny-col-title">{stage.label}</span></div>
      <div className="ny-col-body"><div className="ny-col-list">{[0, 1, 2].map((item) => <SkeletonCard key={item}/>)}</div></div>
    </div>)}
    <div className="ny-col ny-col-archive" data-stage={ARCHIVE_COLUMN.id} data-folded={archiveOpen ? undefined : true} aria-hidden="true">
      {archiveOpen && <div className="ny-col-head"><span className="ny-col-title">{ARCHIVE_COLUMN.label}</span></div>}
    </div></section>
  } else if (snapshot.status === 'failed') {
    body = <StatePanel title="Tidak tersedia" tone="danger" alert action={<Button onClick={refreshNow} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>{snapshot.message ?? 'Sumber data ini tidak bisa dihubungi. Naya mencoba lagi otomatis.'}</StatePanel>
  } else if (source?.availability !== 'available') {
    body = <StatePanel title="Tidak tersedia" tone="warning" action={<Button onClick={refreshNow} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>{source?.error?.message ?? 'Sumber data ini tidak bisa dibaca.'}</StatePanel>
  } else if (all.length === 0 && !archivedCount) {
    body = <StatePanel title="Belum ada tugas" action={canInstruct ? <Button variant="primary" onClick={() => setInstructing(true)} icon={<Plus {...CONTROL_ICON}/>}>Instruksi Baru</Button> : undefined}>{emptyText}</StatePanel>
  } else {
    body = <>
      {phone && <div className="ny-board-tabs" role="tablist" aria-label="Kolom papan">{view.columns.map((column, at) => {
        const counter = columnCounter(column, view.filtered)
        return <button key={column.id} ref={(element) => { tabs.current[at] = element }} type="button" role="tab" id={tabDomId(column.id)} className="ny-tab" data-stage={column.id}
          aria-selected={at === selectedTab} aria-controls={columnDomId(column.id)} tabIndex={at === selectedTab ? 0 : -1} onClick={() => setTab(at)} onKeyDown={onTabKeyDown}>
          {TAB_LABEL[column.id]
            ? <><span className="ny-tab-label" aria-hidden="true">{TAB_LABEL[column.id]}</span><span className="ny-sr-only">{column.label}</span></>
            : <span className="ny-tab-label">{column.label}</span>}
          <span className="ny-tab-count" aria-hidden="true">{counter.text}</span><span className="ny-sr-only">, {counter.label}</span>
        </button>
      })}</div>}
      <div className="ny-board-jump" role="group" aria-label="Lompat ke kolom">{view.columns.map((column) => <button key={column.id} type="button" className="ny-jump" data-stage={column.id} onClick={() => jumpTo(column.id)}>
        {column.label} <span className="ny-jump-count">{columnCounter(column, view.filtered).text}</span>
      </button>)}
      <button type="button" className="ny-jump" data-stage={ARCHIVE_COLUMN.id} onClick={() => jumpTo(ARCHIVE_COLUMN.id)}>
        {ARCHIVE_COLUMN.label}{archiveShown !== undefined && <> <span className="ny-jump-count">{archiveShown}</span></>}
      </button></div>
      <section className="ny-board" data-archive={archiveOpen ? 'open' : 'folded'} aria-label="Papan Tugas">{view.columns.map((column, at) => <BoardColumn key={column.id} column={column} filtered={view.filtered} canInstruct={canInstruct}
        onInstruct={() => setInstructing(true)} onResetFilters={() => applyFilters(resetFilters(filters))} tab={phone ? { selected: at === selectedTab } : undefined}>
        {column.tasks.map((task) => {
          const key = taskKey(task)
          return <li key={key} className="ny-col-item"><TaskCard task={task} card={summaryOf(index, task)} agentName={agentName} tabIndex={grid.activeKey === key ? 0 : -1}
            cardRef={grid.register(key)} onOpen={openCard} onKeyDown={(event) => onCardKeyDown(event, key)} onFocus={() => grid.onFocus(key)}/></li>
        })}
      </BoardColumn>)}{archiveColumn}</section>
    </>
  }

  return <div className="ny-board-page">
    <p className="ny-sr-only" role="status" aria-live="polite">{live}</p>
    <BoardToolbar boards={boardOptions(boards, all)} board={filters.board} onBoard={(board) => applyFilters({ ...filters, board })}
      sync={data ? { fetchedAt: data.fetchedAt, stale: Boolean(snapshot.status === 'ready' && snapshot.stale), busy: manualRefresh && snapshot.refreshing, onRefresh: refreshNow } : undefined}
      query={filters.query} onQuery={(query) => applyFilters({ ...filters, query })} searchRef={searchRef}
      filter={<FilterPopover open={filterOpen} onOpenChange={setFilterOpen} count={filters.pics.length + filters.statuses.length} onReset={() => applyFilters({ ...filters, pics: [], statuses: [] })} sections={[
        { id: 'pic', legend: 'PIC', options: pics, selected: filters.pics, onToggle: (value) => applyFilters({ ...filters, pics: toggle(filters.pics, value) }), empty: 'Belum ada PIC di papan ini.' },
        { id: 'status', legend: 'Status', options: statuses, selected: filters.statuses, onToggle: (value) => applyFilters({ ...filters, statuses: toggle(filters.statuses, value) }), hint: 'Tanpa centang: semua status kecuali Diarsipkan.' },
      ]}/>}
      mine={canMine ? { pressed: filters.mine, onToggle: () => applyFilters({ ...filters, mine: !filters.mine }) } : undefined}
      onInstruct={canInstruct ? () => setInstructing(true) : undefined}/>
    {chips.length > 0 && <div className="ny-board-meta"><ActiveFilterChips chips={chips} onChange={applyFilters} onReset={() => applyFilters(resetFilters(filters))}/></div>}
    {snapshot.status === 'ready' && snapshot.stale && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang. Menampilkan data terakhir ({formatTime(snapshot.data.fetchedAt)}).</span>
      <button type="button" className="ny-link-button" onClick={refreshNow}>Coba lagi</button>
    </div>}
    {data?.failedBoards && <div className="ny-banner" data-tone="warning" role="status"><span>Board {data.failedBoards.join(', ')} tidak bisa dibaca; menampilkan board lain.</span></div>}
    {boardNotice && <div className="ny-banner ny-board-notice"><span>{boardNotice}</span></div>}
    {body}
    {canInstruct && ready && <button type="button" className="ny-fab" onClick={() => setInstructing(true)} aria-label="Buat instruksi baru"><Plus size={20} strokeWidth={ICON_STROKE} aria-hidden="true"/>Baru</button>}
    {instructing && <InstructionModal boards={boards} onClose={() => setInstructing(false)} onCreated={() => { refreshAll(); setAnnouncement('Instruksi terkirim ke Naya. Kartunya muncul di kolom Masuk.') }}/>}
    {shownTask && <TaskDetailDrawer task={shownTask} card={summaryOf(index, shownTask)} agentName={agentName} onClose={closeCard} onChanged={refreshAll} onDeleted={onDeleted} returnFocus={cardToFocus}
      titleOf={(id) => [...all, ...archived.cards].find((task) => task.id === id && task.board === shownTask.board)?.title} onOpenTask={openRelated}/>}
  </div>
}
