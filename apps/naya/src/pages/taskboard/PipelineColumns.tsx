import type { AgentName } from '../../agent-name.ts'
import { agentLabel, POOL_LABEL, PRESENCE_LABEL, teamLabel } from '../../format.ts'
import type { CardSummary, Task } from '../../types.ts'
import { PILLS, pillOf, STAGES, stageOf } from '../../pipeline.ts'
import { statusLabel } from './task-labels.ts'

/** The four flow columns of cards (Masuk → Dikerjakan AI → Review → Selesai). */
export function PipelineColumns({ tasks, multiBoard, onOpen, agentName = agentLabel, cards = [] }: { tasks: Task[]; multiBoard: boolean; onOpen: (task: Task, trigger: HTMLButtonElement) => void; agentName?: AgentName; cards?: CardSummary[] }) {
  return <div className="pipeline-scroll"><section className="pipeline" aria-label="Alur tugas">{STAGES.map((stage, index) => {
    const items = tasks.filter((task) => stageOf(task.status) === index).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    return <section key={stage.id} className="pipe-col" aria-label={`Kolom ${index + 1} ${stage.label}`}>
      <header className="pipe-col-head"><h2>{index + 1} · {stage.label}</h2><span className="mono">{items.length}</span></header>
      <div className="pipe-col-body">{items.length === 0 ? <p className="column-empty">—</p> : items.map((task) => {
        const pill = pillOf(task.status)
        const card = cards.find((item) => item.taskId === task.id && item.board === (task.board ?? 'default'))
        return <button type="button" className={`pipe-card card-${pill}`} key={`${task.board ?? ''}-${task.status}-${task.id ?? task.title}`} onClick={(event) => onOpen(task, event.currentTarget)} aria-label={`${task.title}. ${statusLabel(task.status)}. Buka detail tugas.`}>
          <span className="pipe-card-head"><span className={`pill pill-${pill}`}>{PILLS[pill].label}</span>{task.id && <span className="mono">#{task.id}</span>}</span>
          <strong>{task.title}</strong>
          <span className={`pipe-bar pill-${pill}`}><span style={{ width: `${((stageOf(task.status) + 1) / STAGES.length) * 100}%` }}/></span>
          {card?.next && task.status === 'review' && <span className="pipe-card-next">{card.next.step === 'none' ? '✓ Cukup sampai agent' : <>→ {POOL_LABEL[card.next.step]}: {card.next.suggested ? `${card.next.suggested.name}${card.next.pic ? '' : ` (saran · ${PRESENCE_LABEL[card.next.suggested.presence]})`}` : 'belum ada yang tersedia'}</>}</span>}
          <span className="pipe-card-foot"><span>AI: {task.assignee ? agentName(task.assignee) : 'belum ditugaskan'}{card?.picName ? ` · PIC: ${card.picName}` : card?.group ? ` · PIC: ${teamLabel(card.group)}` : ''}{card?.total ? ` · ✓ ${card.done}/${card.total}` : ''}</span><span className="mono">{multiBoard && task.board ? `${task.board} · ` : ''}{task.priority ? `P${task.priority}` : ''}</span></span>
        </button>
      })}</div>
    </section>
  })}</section></div>
}
