import { useEffect, useState } from 'react'
import type { AgentName } from '../../agent-name.ts'
import { agentLabel, formatDateTime, formatRelative } from '../../format.ts'
import { loadSnapshot, type RequestState } from '../../request-state.ts'
import type { Task, TaskDetailSnapshot, TeamComment } from '../../types.ts'
import { ChecklistPanel } from '../../checklist.tsx'
import { Markdown } from '../../markdown.tsx'
import { PILLS, pillOf, STAGES, stageOf } from '../../pipeline.ts'
import { Dialog } from '../../ui.tsx'
import { ReviewPanel } from './ReviewPanel.tsx'
import { TaskExports } from './TaskExports.tsx'
import { TaskAttachments } from './TaskAttachments.tsx'
import { blockedBy, commentText } from './task-labels.ts'

/** Where the task is in the flow, as in the card detail of the design. */
function StageSteps({ status }: { status: string }) {
  const current = stageOf(status)
  return <ol className="pipe-steps" aria-label="Alur tugas">{STAGES.map((stage, index) => <li key={stage.id} className={index < current || status === 'done' ? 'past' : index === current ? `now pill-${pillOf(status)}` : ''} aria-current={index === current ? 'step' : undefined}><span className="mono">{index + 1}</span>{stage.label}</li>)}</ol>
}

/** Who asked for it and when it moved, as one sentence instead of a grid of timestamps. */
function TaskStory({ createdAt, createdBy, startedAt, completedAt }: { createdAt?: string; createdBy?: string; startedAt?: string; completedAt?: string }) {
  const parts = [
    createdAt && <span key="created" title={formatDateTime(createdAt)}>Diminta {createdBy ? <>oleh <b>{createdBy}</b> </> : ''}{formatRelative(createdAt)}</span>,
    startedAt && <span key="started" title={formatDateTime(startedAt)}>mulai dikerjakan {formatRelative(startedAt)}</span>,
    completedAt && <span key="done" title={formatDateTime(completedAt)}>selesai {formatRelative(completedAt)}</span>,
  ].filter(Boolean)
  return parts.length ? <p className="task-story">{parts.flatMap((part, index) => index ? [' · ', part] : [part])}</p> : null
}

export function TaskDetailDialog({ task, onClose, onOpenTask, onChanged, titleOf, agentName = agentLabel }: { task: Task; onClose: () => void; onOpenTask?: (id: string) => void; onChanged?: () => void; titleOf?: (id: string) => string | undefined; agentName?: AgentName }) {
  const [state, setState] = useState<RequestState<TaskDetailSnapshot>>({ status: 'pending' })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!task.id) return
    let active = true
    setState({ status: 'pending' })
    void loadSnapshot<TaskDetailSnapshot>(`/api/tasks/${encodeURIComponent(task.id)}${task.board ? `?board=${encodeURIComponent(task.board)}` : ''}`).then((next) => { if (active) setState(next) })
    return () => { active = false }
  }, [task.id, task.board, version])
  const [teamComments, setTeamComments] = useState<TeamComment[]>([])
  useEffect(() => {
    if (!task.id) return
    let active = true
    void loadSnapshot<TeamComment[]>(`/api/tasks/${encodeURIComponent(task.id)}/team-comments${task.board ? `?board=${encodeURIComponent(task.board)}` : ''}`).then((next) => { if (active && next.status === 'ready') setTeamComments(next.data) })
    return () => { active = false }
  }, [task.id, task.board, version])
  const detail = state.status === 'ready' && state.data.task.availability === 'available' ? state.data.task.data : null
  const failed = !task.id || state.status === 'failed' || (state.status === 'ready' && !detail)
  const status = detail?.status ?? task.status
  const assignee = detail?.assignee ?? task.assignee
  const priority = detail?.priority ?? task.priority
  const blocked = detail ? blockedBy(detail.comments) : undefined
  const related = (label: string, ids: string[]) => ids.length > 0 && <section className="task-section"><p className="eyebrow">{label}</p><ul className="task-related">{ids.map((id) => <li key={id}><button type="button" className="link-button" onClick={() => onOpenTask?.(id)}>{titleOf?.(id) ?? id}</button></li>)}</ul></section>
  return <Dialog labelledBy="task-detail-title" onClose={onClose} closeLabel={`Tutup detail ${task.title}`} className="task-detail">
    <p className="eyebrow">TUGAS{task.board ? ` · ${task.board.toUpperCase()}` : ''}</p>
    <h2 id="task-detail-title">{detail?.title ?? task.title}</h2>
    <div className="task-meta"><span className={`pill pill-${pillOf(status)}`}>{status === 'blocked' && detail ? (blocked === 'rejected' ? '✕ Ditolak' : '✕ Tertahan') : PILLS[pillOf(status)].label}</span><span className={`chip ${assignee ? '' : 'chip-muted'}`}>{assignee ? `PIC: ${agentName(assignee)}` : 'Belum ditugaskan'}</span>{priority ? <span className="chip chip-priority">Prioritas {priority}</span> : null}</div>
    {detail && <TaskStory {...detail}/>}
    <StageSteps status={status}/>
    {state.status === 'pending' && task.id && <p className="muted">Memuat detail tugas…</p>}
    {failed && <p className="file-notice">{task.id ? 'Detail lengkap belum bisa dimuat. Menampilkan ringkasan dari papan.' : 'Hanya ringkasan dari papan yang tersedia untuk tugas ini.'}</p>}
    {detail && <>
      {status === 'blocked' && detail.lastError && <section className="task-section"><p className="eyebrow">KENAPA TERTAHAN</p><p className="task-prose task-prose-bad">{detail.lastError}</p></section>}
      <section className="task-section"><p className="eyebrow">INSTRUKSI</p>{detail.body ? <Markdown className="task-prose" text={detail.body}/> : <p className="muted">Tidak ada instruksi tambahan selain judul.</p>}</section>
      {detail.result && <section className="task-section"><p className="eyebrow">HASIL KERJA</p><Markdown className="task-prose" text={detail.result}/></section>}
      <TaskExports task={task} version={version}/>
      <TaskAttachments task={task} version={version}/>
      {/* Hermes parents are what this card waits on (a split card's subtasks, a chain's previous step). */}
      {related('MEMAKAI HASIL DARI', detail.parents)}
      {related('HASILNYA DIPAKAI OLEH', detail.children)}
      {task.id && <ChecklistPanel taskId={task.id} board={task.board} version={version} onDone={() => { setVersion((value) => value + 1); onChanged?.() }}/>}
      {detail.comments.length > 0 && <section className="task-section"><p className="eyebrow">HASIL & CATATAN AGENT</p><ul className="task-timeline">{detail.comments.map((comment, index) => <li key={index}><b>{agentName(comment.author)}</b><small title={formatDateTime(comment.createdAt)}>{formatRelative(comment.createdAt)}</small><Markdown className="md-compact" text={commentText(comment.body)}/></li>)}</ul></section>}
      {teamComments.length > 0 && <section className="task-section"><p className="eyebrow">DISKUSI TIM</p><p className="muted">Hanya untuk anggota tim; agent tidak membaca bagian ini.</p><ul className="task-timeline">{teamComments.map((comment) => <li key={comment.id}><b>{comment.author}</b><small title={formatDateTime(comment.createdAt)}>{formatRelative(comment.createdAt)}</small><Markdown className="md-compact" text={comment.body}/></li>)}</ul></section>}
    </>}
    <ReviewPanel task={task} status={status} blocked={blocked} onDone={() => { setVersion((value) => value + 1); onChanged?.() }}/>
  </Dialog>
}
