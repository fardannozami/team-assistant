import { ArrowLeft, Ban, Lock } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import type { AgentName } from '../../../agent-name.ts'
import { apiPost, useMe } from '../../../access.ts'
import { Accordion, Badge, Button, CARD_ICON, CONTROL_ICON, Dialog } from '../../../components/ny-ui/index.ts'
import { COMPACT, useMediaQuery } from '../../../design/use-media-query.ts'
import { usePeople } from '../../../people.ts'
import type { CardSummary, Task } from '../../../types.ts'
import { ARCHIVED_NOTE, archiveCan } from '../archive-model.ts'
import { BlockedResolutionBanner } from './BlockedResolutionBanner.tsx'
import { CardArchiveActions } from './CardArchiveActions.tsx'
import { ChecklistReviewPanel } from './ChecklistReviewPanel.tsx'
import { breadcrumbOf, canRejectCard, canRetryCard, mayAssign, resolveResult, reviewFirst } from './detail-model.ts'
import type { Mutate, Notice } from './detail-types.ts'
import { DraftGuard } from './draft-guard.tsx'
import { InstructionSection } from './InstructionSection.tsx'
import { PropertyRail, PropertySummaryBar } from './PropertyRail.tsx'
import { RejectCardDialog } from './RejectCardDialog.tsx'
import { ResultAttachments, ResultDownloads, ResultMarkdownViewer } from './ResultSection.tsx'
import { TaskActivityTabs } from './TaskActivityTabs.tsx'
import { useTaskDetail } from './use-task-detail.ts'

/**
 * The card detail, Jira style (NAYA_REDESIGN_RULES.md §4.6): a wide panel that slides in from the right
 * (a Radix Dialog, `variant="sheet"`: `min(1080px, 80vw)` from 1024px, `min(720px, 94vw)` on a tablet, full
 * screen on a phone). A sticky header holds the breadcrumb `{board} / #{id}`, "Privat", "Tolak Kartu", close and
 * the full title. From 1024px, two columns: the work (blocked banner, instruction, checklist, result, activity
 * tabs) on the left and the property rail on the right. Below 1024px one column: the rail becomes a summary
 * bar (with "Ganti PIC") and a closed "Properti, Kartu Terkait & Info Agent" accordion above the work.
 *
 * Focus goes to the close button on open and back to the card that opened it on close (Escape, the X or a
 * click on the backdrop; a click outside is ignored while a form holds unsent text). Opening a related card
 * swaps the content under the same panel (a checklist item opens its own sub-card the same way); the header
 * then offers "Kembali ke …" to the card it came from, so a person never loses the parent card.
 *
 * Arsip: the header also holds "Arsipkan" (CardArchiveActions). An archived card reads as it was left, with no
 * PIC, plan, decision or comment changes, and offers "Pulihkan" and "Hapus" instead; once deleted, the drawer
 * closes (`onDeleted`).
 */
export function TaskDetailDrawer({ task, card, agentName, titleOf, onOpenTask, onClose, onChanged, onDeleted, returnFocus }: {
  task: Task
  /** The card's human side from the board list, shown until the checklist has loaded. */
  card: CardSummary | undefined
  agentName: AgentName
  titleOf: (id: string) => string | undefined
  onOpenTask: (id: string) => void
  onClose: () => void
  /** The board should read its list again (an action changed the card). */
  onChanged: () => void
  /** The card was deleted for good: the board closes the drawer and says so (without it, the drawer just closes). */
  onDeleted?: (task: Task) => void
  /** Where focus goes on close: the card that opened the drawer. */
  returnFocus: () => HTMLElement | null | undefined
}) {
  const me = useMe()
  const people = usePeople()
  const compact = useMediaQuery(COMPACT)
  const [version, setVersion] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [notice, setNotice] = useState<{ key: string; value: Notice }>()
  const rejectButton = useRef<HTMLButtonElement>(null)
  // The cards opened before this one in the same panel, the latest last.
  const [trail, setTrail] = useState<{ id: string; title: string }[]>([])
  const { detail, loading, unavailable, teamComments, checklist, checklistFailed } = useTaskDetail(task, version)

  const key = `${task.board ?? ''}/${task.id ?? task.title}`
  const status = detail?.status ?? task.status
  const title = detail?.title ?? task.title
  // One request per action: when it succeeds the drawer reads the card again and the board refreshes.
  const mutate: Mutate = useCallback(async <T,>(path: string, body: Record<string, unknown> = {}) => {
    const result = await apiPost<T>(`/api/tasks/${encodeURIComponent(task.id ?? '')}/${path}`, { ...body, ...(task.board ? { board: task.board } : {}) })
    if (result.ok) { setVersion((value) => value + 1); onChanged() }
    return result
  }, [task.id, task.board, onChanged])
  const openTask = (id: string) => {
    if (task.id && id !== task.id) setTrail((cards) => [...cards, { id: task.id!, title }])
    onOpenTask(id)
  }
  // The address can move on its own (back in the browser); skip a step that is the card already shown.
  const back = [...trail].reverse().find((card) => card.id !== task.id)
  const goBack = () => {
    if (!back) return
    setTrail((cards) => cards.slice(0, cards.lastIndexOf(back)))
    onOpenTask(back.id)
  }
  const announce = (value: string) => setNotice({ key, value: { ok: true, text: value } })
  const current = notice?.key === key ? notice.value : undefined
  if (!me) return null

  // An archived card is read only until it is restored (the API refuses its review actions too).
  const archived = status === 'archived'
  const assign = mayAssign(me.can) && !archived
  const rail = {
    task, detail, checklist, card, people, agentName, titleOf, onOpenTask: openTask, mutate, canAssign: assign, canPlan: me.can.instruct && !archived,
    isLead: !archived && Boolean(me.user.lead) && me.user.lead === checklist?.next?.step,
  }
  const folded = reviewFirst(status)
  const checklistSection = checklist && (folded || checklist.items.length > 0 || checklist.continuesFrom) && <ChecklistReviewPanel checklist={checklist} mutate={mutate} onOpenTask={openTask}/>
  // The agent's work, not the approval sentence Hermes keeps in `result` once the card is approved.
  const work = resolveResult(detail)
  const result = <>
    {work && <ResultMarkdownViewer text={work.text} note={work.truncated ? 'Pratinjau dipotong di 4.000 karakter. Unduh hasil untuk versi lengkap.' : undefined}/>}
    <ResultDownloads task={task} version={version}/>
    <ResultAttachments task={task} version={version}/>
  </>
  const instruction = <InstructionSection body={detail?.body} folded={folded} loading={loading}/>
  const main = <div className="ny-drawer-main">
    {current && <p className={current.ok ? 'ny-form-success' : 'ny-form-error'} role={current.ok ? 'status' : 'alert'}>{current.text}</p>}
    {archived && <p className="ny-banner ny-archived-note" role="note">{ARCHIVED_NOTE}</p>}
    {status === 'blocked' && <BlockedResolutionBanner detail={detail} canRetry={canRetryCard(me.can.review, status)} mutate={mutate}/>}
    {loading && task.id && <p className="ny-hint" role="status">Memuat detail tugas…</p>}
    {unavailable && <p className="ny-banner" data-tone="warning" role="status">{task.id ? 'Detail lengkap belum bisa dimuat. Menampilkan ringkasan dari papan.' : 'Hanya ringkasan dari papan yang tersedia untuk tugas ini.'}</p>}
    {checklistFailed && <p className="ny-form-error" role="alert">Checklist belum bisa dimuat. {checklistFailed}</p>}
    {folded ? <>{checklistSection}{result}{instruction}</> : <>{instruction}{result}{checklistSection}</>}
    {task.id && <TaskActivityTabs detail={detail} teamComments={teamComments} agentName={agentName} canComment={me.can.comment && !archived} mutate={mutate}/>}
  </div>

  return <Dialog variant="sheet" className="ny-task-sheet" onOpenChange={(open) => { if (!open) onClose() }} title={title} closeLabel={`Tutup detail ${task.title}`}
    dismissible={!dirty && !rejecting} returnFocus={returnFocus}
    eyebrow={<>
      {back && <button type="button" className="ny-link-button ny-back" onClick={goBack}><ArrowLeft {...CARD_ICON}/>Kembali ke {back.title}</button>}
      <span className="ny-crumb" title={breadcrumbOf(task)}>{breadcrumbOf(task)}</span>
    </>}
    meta={task.private ? <Badge icon={<Lock {...CARD_ICON}/>} className="ny-private">Privat</Badge> : undefined}
    actions={<>
      <CardArchiveActions task={task} status={status} title={title} can={archiveCan(me)} mutate={mutate} onNotice={(value) => setNotice({ key, value })} onDeleted={() => (onDeleted ? onDeleted({ ...task, title }) : onClose())}/>
      {canRejectCard(me.can.review, status) && task.id && <Button ref={rejectButton} variant="danger" className="ny-reject-card" aria-label="Tolak Kartu" icon={<Ban {...CONTROL_ICON}/>} onClick={() => setRejecting(true)}><span>Tolak<span className="ny-reject-more"> Kartu</span></span></Button>}
    </>}>
    <DraftGuard key={key} onChange={setDirty}>
      <div className="ny-drawer-body">
        {compact
          ? <div className="ny-drawer-compact">
            <PropertySummaryBar task={task} detail={detail} checklist={checklist} card={card} people={people} mutate={mutate} canAssign={assign}/>
            <Accordion title="Properti, Kartu Terkait & Info Agent" className="ny-compact-props"><PropertyRail {...rail} picInSummary/></Accordion>
            {main}
          </div>
          : <>{main}<aside className="ny-drawer-rail" aria-label="Properti kartu"><PropertyRail {...rail}/></aside></>}
      </div>
      {rejecting && <RejectCardDialog mutate={mutate} onClose={() => setRejecting(false)} onRejected={announce}
        returnFocus={() => rejectButton.current ?? document.querySelector<HTMLElement>('.ny-task-sheet .ny-modal-close')}/>}
    </DraftGuard>
  </Dialog>
}
