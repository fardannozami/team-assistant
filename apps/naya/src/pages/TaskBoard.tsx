import { useRef, useState } from 'react'
import { useAgentName } from '../agent-name.ts'
import { useMe } from '../access.ts'
import { usePolling } from '../polling.ts'
import type { CardSummary, Task, TaskBoardSnapshot } from '../types.ts'
import { PILLS, type Pill } from '../pipeline.ts'
import { EmptyState, PageTitle, SearchInput, SourceStatus, Unavailable } from '../ui.tsx'
import { InstructionDialog } from './taskboard/InstructionDialog.tsx'
import { PipelineColumns } from './taskboard/PipelineColumns.tsx'
import { TaskDetailDialog } from './taskboard/TaskDetailDialog.tsx'
import { FILTERS, UNASSIGNED } from './taskboard/task-labels.ts'

export { PipelineColumns, TaskDetailDialog }

export function TaskBoard() {
  const snapshot = usePolling<TaskBoardSnapshot>('/api/tasks', 10_000)
  const cards = usePolling<CardSummary[]>('/api/cards', 15_000)
  const [query, setQuery] = useState('')
  const [assignee, setAssignee] = useState('all')
  const [board, setBoard] = useState('all')
  const [openTask, setOpenTask] = useState<Task | undefined>()
  const [filter, setFilter] = useState('all')
  const [instructing, setInstructing] = useState(false)
  const me = useMe()
  const agentName = useAgentName()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const closeTask = () => { setOpenTask(undefined); trigger.current?.focus() }
  const data = snapshot.status === 'ready' ? snapshot.data : undefined
  const tasks = data?.tasks
  const all = tasks?.data ?? []
  const assignees = [...new Set(all.map((task) => task.assignee ?? UNASSIGNED))].sort()
  const boards = data?.boards ?? []
  const multiBoard = boards.length > 1
  const needle = query.trim().toLowerCase()
  const statuses = FILTERS.find((item) => item.id === filter)?.statuses
  const visible = all.filter((task) => (!statuses || statuses.includes(task.status)) && (assignee === 'all' || (task.assignee ?? UNASSIGNED) === assignee) && (board === 'all' || task.board === board) && (!needle || `${task.title} ${task.id ?? ''} ${task.assignee ?? ''} ${task.assignee ? agentName(task.assignee) : ''}`.toLowerCase().includes(needle)))
  // Without the "allTasks" view the API sends only the cards this person is the PIC of.
  const own = me ? !me.can.see.allTasks : false
  return <><PageTitle eyebrow="HERMES KANBAN" title="Papan tugas">{own
    ? 'Kartu yang ditugaskan kepada Anda, diperbarui tiap 10 detik. Buka kartu untuk melihat hasil AI dan memutuskan tiap item checklist.'
    : 'Semua tugas tim AI dari Kanban Hermes, diperbarui tiap 10 detik. AI menyusun draf; PIC manusia memutuskan tiap item checklist (Selesai, Feedback, atau Ditolak) sebelum kartu maju.'}</PageTitle>
    {me?.can.instruct && <div className="toolbar"><button type="button" className="primary-button" onClick={() => setInstructing(true)}>＋ Instruksi ke Naya</button></div>}
    {instructing && <InstructionDialog boards={boards} onClose={() => setInstructing(false)} onCreated={snapshot.refresh}/>}
    <SourceStatus source={tasks} fetchedAt={data?.fetchedAt} request={snapshot}/><Unavailable source={tasks} request={snapshot}/>
    {data?.failedBoards && <p className="file-notice">Board {data.failedBoards.join(', ')} tidak bisa dibaca; menampilkan board lain.</p>}
    {tasks?.availability === 'available' && (all.length === 0 ? <EmptyState title="Belum ada tugas">{own ? 'Belum ada kartu yang ditugaskan kepada Anda. Saat AI menyerahkan hasil kerja ke Anda, kartunya muncul di sini dan di Tugas Saya.' : multiBoard ? `Tidak ada tugas terbuka di ${boards.length} board Kanban.` : 'Kanban Hermes masih kosong.'} {own ? '' : me?.can.instruct ? 'Mulai dengan tombol "Instruksi ke Naya".' : 'Tugas baru dibuat oleh Owner, Admin, atau PM.'}</EmptyState> : <>
      <div className="pipe-filters" role="group" aria-label="Saring status">{FILTERS.map((item) => <button type="button" key={item.id} className={`pipe-filter${item.statuses ? ` pill-${item.id}` : ''}`} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label} <b className="mono">{item.statuses ? all.filter((task) => item.statuses!.includes(task.status)).length : all.length}</b></button>)}</div>
      <div className="toolbar"><SearchInput value={query} onChange={setQuery} label="Cari tugas"/><label className="select-label">PIC <select value={assignee} onChange={(event) => setAssignee(event.target.value)}><option value="all">Semua ({all.length})</option>{assignees.map((name) => <option key={name} value={name}>{name === UNASSIGNED ? name : agentName(name)}</option>)}</select></label>{multiBoard && <label className="select-label">Board <select value={board} onChange={(event) => setBoard(event.target.value)}><option value="all">Semua board</option>{boards.map((item) => <option key={item.slug} value={item.slug}>{item.name}{item.current ? ' (aktif)' : ''}</option>)}</select></label>}<span className="toolbar-count">{visible.length} tampil</span></div>
      <PipelineColumns tasks={visible} multiBoard={multiBoard} agentName={agentName} cards={cards.status === 'ready' ? cards.data : []} onOpen={(task, trigger_) => { trigger.current = trigger_; setOpenTask(task) }}/>
      <section className="pipe-legend" aria-label="Legenda"><span className="eyebrow">LEGENDA</span>{(Object.keys(PILLS) as Pill[]).map((pill) => <span key={pill}><span className={`pill pill-${pill}`}>{PILLS[pill].label}</span> {PILLS[pill].legend}</span>)}</section>
    </>)}
    {openTask && <TaskDetailDialog key={`${openTask.board ?? ''}-${openTask.id ?? openTask.title}`} task={openTask} onClose={closeTask} onChanged={() => { snapshot.refresh(); cards.refresh() }} agentName={agentName} titleOf={(id) => all.find((task) => task.id === id && task.board === openTask.board)?.title} onOpenTask={(id) => setOpenTask(all.find((task) => task.id === id && task.board === openTask.board) ?? { id, title: id, status: 'unknown', ...(openTask.board ? { board: openTask.board } : {}) })}/>}
  </>
}
