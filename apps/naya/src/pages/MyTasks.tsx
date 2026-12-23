import { Plus, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '../access.ts'
import { useAgentName } from '../agent-name.ts'
import { Button, CONTROL_ICON, ICON_STROKE } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { useHotkeys } from '../design/use-hotkeys.ts'
import { useRovingGrid } from '../design/use-roving-grid.ts'
import { formatTime } from '../format.ts'
import { usePeople } from '../people.ts'
import { usePolling } from '../polling.ts'
import { cardFromHash, cardHash } from '../routes.ts'
import type { CardSummary, InboxEntry, Task, TaskBoardSnapshot } from '../types.ts'
import { ActiveFilterChips } from './board/ActiveFilterChips.tsx'
import { BoardToolbar } from './board/BoardToolbar.tsx'
import { FilterPopover } from './board/FilterPopover.tsx'
import { InstructionModal } from './board/InstructionModal.tsx'
import { TaskGroup } from './board/TaskGroup.tsx'
import { TaskListRow, TaskListSkeleton } from './board/TaskListRow.tsx'
import { TaskDetailDrawer } from './board/detail/TaskDetailDrawer.tsx'
import { deleteDoneText, keyAfterDelete } from './board/archive-model.ts'
import { boardOptions, summaryIndex, summaryOf, taskKey, toggle, viewerOf } from './board/board-model.ts'
import {
  DEFAULT_MY_FILTERS, inboxTask, MY_FILTERED_EMPTY, myFilterChips, myStatusOptions, myTasks, myTasksView, PRIORITY_OPTIONS, resetMyFilters, sameCard,
  type MyTaskFilters,
} from './board/my-tasks-model.ts'

const NO_CARDS: CardSummary[] = []
const NO_ENTRIES: InboxEntry[] = []
const PAGE = 'Tugas Saya'
/** Selesai is folded by default, so finished work never pushes the open queue down. */
const DONE = 3

/**
 * Tugas Saya (NAYA_REDESIGN_RULES.md §5.1, Fase 4): my personal work queue as a grouped action list, centred
 * (max 1040px): Tertahan, Perlu Review, Sedang Berjalan & Antrean, then Selesai (folded). It speaks the design
 * system of Papan Tugas: the same toolbar (board, search "/", Filter "F", refresh, "Instruksi Baru" "N"), filter
 * chips, priority colours, badges and avatars, the FAB on phones, and the TaskDetailDrawer. "Mine" is what the
 * existing data says (inbox + the card's PIC, or everything the server sends an Employee; my-tasks-model.ts).
 *
 * WhatsApp links (`#/my-tasks/<board>/<id>`) open a card straight away, even one no longer waiting on me;
 * closing goes back to `#/my-tasks` and focus to the row that opened it. A card deleted from the drawer (Owner,
 * Admin) closes the same way, with a notice for a few seconds and focus on the row that took its place.
 * No drag and drop.
 */
export function MyTasks() {
  const me = useMe()
  const snapshot = usePolling<TaskBoardSnapshot>('/api/tasks', 10_000)
  const cards = usePolling<CardSummary[]>('/api/cards', 15_000)
  const inbox = usePolling<InboxEntry[]>('/api/inbox', 15_000)
  const people = usePeople()
  const agentName = useAgentName()
  const [filters, setFilters] = useState<MyTaskFilters>(DEFAULT_MY_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [doneOpen, setDoneOpen] = useState(false)
  const [instructing, setInstructing] = useState(false)
  const [linked, setLinked] = useState(() => (typeof window === 'undefined' ? null : cardFromHash(window.location.hash)))
  // A card without an id has no link to write; it opens from state.
  const [loose, setLoose] = useState<Task>()
  const [announcement, setAnnouncement] = useState('')
  const [manualRefresh, setManualRefresh] = useState(false)
  // What a deleted card leaves behind (the drawer has closed): "Kartu … dihapus permanen."
  const [notice, setNotice] = useState<string>()
  const trigger = useRef<HTMLElement | null>(null)
  const triggerKey = useRef<string>(undefined)
  // The card shown in the drawer was deleted: focus goes to the row that took its place, not one that is gone.
  const deleted = useRef<{ next?: string }>(undefined)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onHashChange = () => setLinked(cardFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const data = snapshot.status === 'ready' ? snapshot.data : undefined
  const source = data?.tasks
  const all = source?.data ?? []
  const boards = data?.boards ?? []
  const entries = inbox.status === 'ready' ? inbox.data : NO_ENTRIES
  const index = summaryIndex(cards.status === 'ready' ? cards.data : NO_CARDS)
  const canInstruct = Boolean(me?.can.instruct)
  // Without the "allTasks" view the API sends only the cards this person may open: all of them are theirs (G-09).
  const own = me ? !me.can.see.allTasks : false
  const viewer = viewerOf(me?.user.employeeId ?? null, people)
  const mine = myTasks(all, index, entries, viewer, own)
  const view = myTasksView(mine, filters, entries)
  const statuses = myStatusOptions(mine, filters.board)
  const chips = myFilterChips(filters)
  const openCount = mine.filter((task) => task.status !== 'archived').length
  // Staff need the card summaries to know which cards are theirs; an Employee does not.
  const needsCards = !own
  const pending = snapshot.status === 'pending' || inbox.status === 'pending' || (needsCards && cards.status === 'pending')
  const failure = [snapshot, inbox, ...(needsCards ? [cards] : [])].find((state) => state.status === 'failed')
  const stale = [snapshot, inbox, cards].some((state) => state.status === 'ready' && state.stale)
  const ready = !pending && !failure && source?.availability === 'available' && openCount > 0
  const isOpen = (at: number) => at !== DONE || doneOpen
  // Arrow keys walk the rows that are on screen, top to bottom, across the open groups.
  const groupsShown = view.groups.filter((group) => group.tasks.length > 0)
  const rowKeys = groupsShown.filter((group) => isOpen(group.index)).flatMap((group) => group.tasks.map(taskKey))
  const list = useRovingGrid([rowKeys])
  // The board name next to a title, only while every board is on screen and it is not the default one.
  const boardName = (task: Task) => {
    const slug = task.board ?? 'default'
    if (filters.board !== 'all' || slug === 'default') return null
    return boards.find((board) => board.slug === slug)?.name ?? slug
  }

  const applyFilters = (next: MyTaskFilters) => {
    setFilters(next)
    setAnnouncement(`${myTasksView(mine, next, entries).shown} tugas ditampilkan.`)
  }
  const refreshAll = () => { snapshot.refresh(); cards.refresh(); inbox.refresh() }
  const refreshNow = () => { setManualRefresh(true); refreshAll() }
  const busy = snapshot.refreshing || inbox.refreshing || cards.refreshing
  // Say how a refresh the person asked for went, once it has.
  useEffect(() => {
    if (!manualRefresh || busy) return
    setManualRefresh(false)
    setAnnouncement(snapshot.status === 'ready' && !stale ? `Tugas Saya diperbarui ${formatTime(snapshot.data.fetchedAt)}.` : 'Gagal memuat ulang Tugas Saya.')
  }, [manualRefresh, busy, snapshot, stale])
  // The notice of a deletion stays a few seconds (it is also said to screen readers).
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(undefined), 8_000)
    return () => clearTimeout(timer)
  }, [notice])

  useHotkeys({
    '/': () => searchRef.current?.focus(),
    f: () => setFilterOpen((open) => !open),
    ...(canInstruct ? { n: () => setInstructing(true) } : {}),
  })

  // Opening writes the card's link (as WhatsApp links do), so the address always names the open card.
  const openCard = (task: Task, element: HTMLElement) => {
    trigger.current = element
    triggerKey.current = taskKey(task)
    deleted.current = undefined
    if (!task.id) { setLoose(task); return }
    const link = { board: task.board ?? 'default', id: task.id }
    setLinked(link)
    window.location.hash = cardHash(link.board, link.id)
  }
  const closeCard = () => {
    if (linked) window.history.replaceState(null, '', '#/my-tasks')
    setLinked(null)
    setLoose(undefined)
  }
  // Deleted for good from the drawer (Owner, Admin): it closes, the page says so for a few seconds and reads the
  // lists again; focus goes to the row after it (else the one before, else the search box).
  const onDeleted = (task: Task) => {
    deleted.current = { next: keyAfterDelete(rowKeys, taskKey(task)) }
    closeCard()
    setNotice(deleteDoneText(task.title))
    setAnnouncement(deleteDoneText(task.title))
    refreshAll()
  }
  // Focus goes back to the row that opened the drawer, even when a refresh has drawn it again.
  const rowWith = (key: string | undefined) => (key ? [...document.querySelectorAll<HTMLElement>('.ny-row[data-task-key]')].find((element) => element.dataset.taskKey === key) : undefined)
  const rowToFocus = () => (deleted.current ? rowWith(deleted.current.next) ?? searchRef.current : rowWith(triggerKey.current) ?? trigger.current)
  // A link to a card no longer waiting on me still opens it, with whatever the detail shows.
  const linkedEntry = linked ? entries.find((entry) => entry.id === linked.id && entry.board === linked.board) : undefined
  const shownTask: Task | undefined = loose ?? (linked
    ? mine.find((task) => sameCard(task, linked)) ?? all.find((task) => sameCard(task, linked)) ?? (linkedEntry ? inboxTask(linkedEntry) : { id: linked.id, title: `#${linked.id}`, status: 'unknown', board: linked.board })
    : undefined)
  const openRelated = (id: string) => {
    const board = shownTask?.board ?? 'default'
    setLoose(undefined)
    setLinked({ board, id })
    window.location.hash = cardHash(board, id)
  }

  const retry = <Button onClick={refreshNow} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>
  const live = pending ? 'Memuat tugas Anda…' : announcement

  let body
  if (pending) {
    body = <section className="ny-task-groups" aria-label={PAGE} aria-busy="true"><TaskListSkeleton/></section>
  } else if (failure?.status === 'failed') {
    body = <StatePanel title="Tugas Anda belum bisa dimuat" tone="danger" alert action={retry}>{failure.message ?? 'Sumber data ini tidak bisa dihubungi. Naya mencoba lagi otomatis.'}</StatePanel>
  } else if (source?.availability !== 'available') {
    body = <StatePanel title="Tidak tersedia" tone="warning" action={retry}>{source?.error?.message ?? 'Sumber data ini tidak bisa dibaca.'}</StatePanel>
  } else if (openCount === 0) {
    body = <StatePanel title="Belum ada tugas untuk Anda saat ini." action={canInstruct ? <Button variant="primary" onClick={() => setInstructing(true)} icon={<Plus {...CONTROL_ICON}/>}>Buat Instruksi Pertama</Button> : undefined}>
      Saat AI menyerahkan hasil kerja, kartunya muncul di sini dan Anda menerima pesan WhatsApp.
    </StatePanel>
  } else if (view.shown === 0) {
    body = <div className="ny-list-empty">
      {view.filtered
        ? <><p>{MY_FILTERED_EMPTY}</p><button type="button" className="ny-link-button" onClick={() => applyFilters(resetMyFilters(filters))}>Reset filter</button></>
        : <p>Tidak ada tugas Anda di board ini.</p>}
    </div>
  } else {
    body = <section className="ny-task-groups" aria-label={PAGE}>{groupsShown.map((group) => <TaskGroup key={group.id} group={group} filtered={view.filtered}
      collapsible={group.index === DONE} open={isOpen(group.index)} onToggle={() => setDoneOpen((open) => !open)}>
      {group.tasks.map((task) => {
        const key = taskKey(task)
        return <li key={key} className="ny-task-item"><TaskListRow task={task} card={summaryOf(index, task)} agentName={agentName} board={boardName(task)}
          tabIndex={list.activeKey === key ? 0 : -1} rowRef={list.register(key)} onOpen={openCard} onKeyDown={(event) => list.onKeyDown(event, key)} onFocus={() => list.onFocus(key)}/></li>
      })}
    </TaskGroup>)}</section>
  }

  return <div className="ny-mytasks">
    <p className="ny-sr-only" role="status" aria-live="polite">{live}</p>
    <BoardToolbar heading={PAGE} scope={PAGE} searchId="ny-my-search" boards={boardOptions(boards, mine)} board={filters.board} onBoard={(board) => applyFilters({ ...filters, board })}
      sync={data ? { fetchedAt: data.fetchedAt, stale, busy: manualRefresh && busy, onRefresh: refreshNow } : undefined}
      query={filters.query} onQuery={(query) => applyFilters({ ...filters, query })} searchRef={searchRef}
      filter={<FilterPopover open={filterOpen} onOpenChange={setFilterOpen} label="Filter Tugas Saya" count={filters.priorities.length + filters.statuses.length}
        onReset={() => applyFilters({ ...filters, priorities: [], statuses: [] })} sections={[
          { id: 'priority', legend: 'Prioritas', options: PRIORITY_OPTIONS, selected: filters.priorities, onToggle: (value) => applyFilters({ ...filters, priorities: toggle(filters.priorities, value) }) },
          { id: 'status', legend: 'Status', options: statuses, selected: filters.statuses, onToggle: (value) => applyFilters({ ...filters, statuses: toggle(filters.statuses, value) }), empty: 'Belum ada tugas Anda.', hint: 'Tanpa centang: semua status kecuali Diarsipkan.' },
        ]}/>}
      onInstruct={canInstruct ? () => setInstructing(true) : undefined}/>
    {chips.length > 0 && <div className="ny-board-meta"><ActiveFilterChips chips={chips} onChange={applyFilters} onReset={() => applyFilters(resetMyFilters(filters))}/></div>}
    {stale && data && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang. Menampilkan data terakhir ({formatTime(data.fetchedAt)}).</span>
      <button type="button" className="ny-link-button" onClick={refreshNow}>Coba lagi</button>
    </div>}
    {data?.failedBoards && <div className="ny-banner" data-tone="warning" role="status"><span>Board {data.failedBoards.join(', ')} tidak bisa dibaca; menampilkan board lain.</span></div>}
    {notice && <div className="ny-banner ny-board-notice"><span>{notice}</span></div>}
    {body}
    {canInstruct && ready && <button type="button" className="ny-fab" onClick={() => setInstructing(true)} aria-label="Buat instruksi baru"><Plus size={20} strokeWidth={ICON_STROKE} aria-hidden="true"/>Baru</button>}
    {instructing && <InstructionModal boards={boards} onClose={() => setInstructing(false)} onCreated={() => { refreshAll(); setAnnouncement('Instruksi terkirim ke Naya. Kartunya muncul di kolom Masuk di Papan Tugas.') }}/>}
    {shownTask && <TaskDetailDrawer task={shownTask} card={summaryOf(index, shownTask)} agentName={agentName} onClose={closeCard} onChanged={refreshAll} onDeleted={onDeleted} returnFocus={rowToFocus}
      titleOf={(id) => all.find((task) => task.id === id && (task.board ?? 'default') === (shownTask.board ?? 'default'))?.title} onOpenTask={openRelated}/>}
  </div>
}
