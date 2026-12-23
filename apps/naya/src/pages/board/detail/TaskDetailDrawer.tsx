import { ArrowLeft, Lock } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentName } from '../../../agent-name.ts'
import { apiPost, useMe } from '../../../access.ts'
import { Accordion, Badge, CARD_ICON, Dialog, Skeleton } from '../../../components/ny-ui/index.ts'
import { COMPACT, useMediaQuery } from '../../../design/use-media-query.ts'
import { usePeople } from '../../../people.ts'
import type { CardSummary, Task } from '../../../types.ts'
import { ARCHIVED_NOTE, archiveCan } from '../archive-model.ts'
import { BlockedResolutionBanner } from './BlockedResolutionBanner.tsx'
import { CardArchiveActions } from './CardArchiveActions.tsx'
import { ChecklistReviewPanel } from './ChecklistReviewPanel.tsx'
import { ChecklistSkeleton, DrawerMainSkeleton, RailSkeleton, SummaryBarSkeleton } from './DetailSkeleton.tsx'
import { breadcrumbOf, canRetryCard, mayAssign, resolveResult, reviewFirst } from './detail-model.ts'
import type { Mutate, Notice } from './detail-types.ts'
import { DraftGuard } from './draft-guard.tsx'
import { InstructionSection } from './InstructionSection.tsx'
import { PropertyRail, PropertySummaryBar } from './PropertyRail.tsx'
import { ResultAttachments, ResultDownloads, ResultMarkdownViewer } from './ResultSection.tsx'
import { TaskActivityTabs } from './TaskActivityTabs.tsx'
import { createReloadGate, useTaskDetail } from './use-task-detail.ts'

/** Said (to screen readers) while the drawer reads a card for the first time; the skeleton shows it on screen. */
export const DETAIL_LOADING = 'Memuat detail tugas…'

/**
 * The card detail, Jira style (NAYA_REDESIGN_RULES.md §4.6): a wide panel that slides in from the right
 * (a Radix Dialog, `variant="sheet"`: `min(1080px, 80vw)` from 1024px, `min(720px, 94vw)` on a tablet, full
 * screen on a phone). A sticky header holds the breadcrumb `{board} / #{id}`, "Privat", close and
 * the full title. From 1024px, two columns: the work (blocked banner, instruction, checklist, result, activity
 * tabs) on the left and the property rail on the right. Below 1024px one column: the rail becomes a summary
 * bar (with "Ganti PIC") and a closed "Properti, Kartu Terkait & Info Agent" accordion above the work.
 *
 * Focus goes to the close button on open and back to the card that opened it on close (Escape, the X or a
 * click on the backdrop; a click outside is ignored while a form holds unsent text). Opening a related card
 * swaps the content under the same panel (a checklist item opens its own sub-card the same way); the header
 * then offers "Kembali ke …" to the card it came from, so a person never loses the parent card.
 *
 * Arsip: the header also holds "Arsipkan" (CardArchiveActions), and on a done card "Hapus" for Owner and Admin.
 * An archived card reads as it was left, with no PIC, plan, decision or comment changes, and offers "Pulihkan" and
 * "Hapus" instead; once deleted, the drawer closes (`onDeleted`).
 *
 * Loading: until the card has answered, both columns are skeletons shaped like their sections (the header keeps
 * what the board already knows; only a card the board does not know shows a placeholder title). After that, a
 * part still reading (checklist, comments, downloads) holds a skeleton of its own while the rest is usable. An
 * action (`mutate`) waits for the card to be read again before it lets go, so its button turns until the result
 * is on screen; what is shown is kept meanwhile, so nothing jumps and the scroll position stays.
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
  /** The card was deleted for good (with the status it had): the page closes the drawer and says so (without it, the drawer just closes). */
  onDeleted?: (task: Task) => void
  /** Where focus goes on close: the card that opened the drawer. */
  returnFocus: () => HTMLElement | null | undefined
}) {
  const me = useMe()
  const people = usePeople()
  const compact = useMediaQuery(COMPACT)
  const [version, setVersion] = useState(0)
  const latest = useRef(0)
  const [reloads] = useState(createReloadGate)
  const [dirty, setDirty] = useState(false)
  const [notice, setNotice] = useState<{ key: string; value: Notice }>()
  // The cards opened before this one in the same panel, the latest last.
  const [trail, setTrail] = useState<{ id: string; title: string }[]>([])
  const { detail, loading, unavailable, teamComments, commentsLoading, commentsFailed, checklist, checklistLoading, checklistFailed, settledVersion } = useTaskDetail(task, version)

  const key = `${task.board ?? ''}/${task.id ?? task.title}`
  // An action lets go once the card has been read again after it, or when the drawer leaves this card.
  useEffect(() => { reloads.release(settledVersion) }, [reloads, settledVersion])
  useEffect(() => () => reloads.release(Infinity), [reloads, key])
  const status = detail?.status ?? task.status
  const title = detail?.title ?? task.title
  // One request per action: when it succeeds the drawer reads the card again and the board refreshes. It resolves
  // once that read is on screen, so the caller's button turns until then (and is never clickable on the old state).
  const mutate: Mutate = useCallback(async <T,>(path: string, body: Record<string, unknown> = {}) => {
    const result = await apiPost<T>(`/api/tasks/${encodeURIComponent(task.id ?? '')}/${path}`, { ...body, ...(task.board ? { board: task.board } : {}) })
    if (result.ok) {
      const next = ++latest.current
      setVersion(next)
      onChanged()
      await reloads.wait(next)
    }
    return result
  }, [task.id, task.board, onChanged, reloads])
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
  const current = notice?.key === key ? notice.value : undefined
  if (!me) return null

  // An archived card is read only until it is restored (the API refuses its review actions too).
  const archived = status === 'archived'
  const assign = mayAssign(me.can) && !archived
  const rail = {
    task, detail, checklist, checklistLoading, card, people, agentName, titleOf, onOpenTask: openTask, mutate, canAssign: assign, canPlan: me.can.instruct && !archived,
    isLead: !archived && Boolean(me.user.lead) && me.user.lead === checklist?.next?.step,
  }
  const folded = reviewFirst(status)
  // Reading the card for the first time: skeletons; a card the board does not know (a related card, a link) has no title yet.
  const first = loading && Boolean(task.id)
  const untitled = first && task.status === 'unknown'
  const checklistSection = checklist
    ? (folded || checklist.items.length > 0 || checklist.continuesFrom) && <ChecklistReviewPanel checklist={checklist} mutate={mutate} onOpenTask={openTask}/>
    : checklistLoading && folded && <ChecklistSkeleton/>
  // The agent's work, not the approval sentence Hermes keeps in `result` once the card is approved.
  const work = resolveResult(detail)
  const result = <>
    {work && <ResultMarkdownViewer text={work.text} note={work.truncated ? 'Pratinjau dipotong di 4.000 karakter. Unduh hasil untuk versi lengkap.' : undefined}/>}
    <ResultDownloads task={task} version={version} expected={Boolean(work)}/>
    <ResultAttachments task={task} version={version}/>
  </>
  const instruction = <InstructionSection body={detail?.body} folded={folded} loading={loading}/>
  const main = first
    ? <div className="ny-drawer-main" aria-busy="true">
      <p className="ny-sr-only" role="status">{DETAIL_LOADING}</p>
      {archived && <p className="ny-banner ny-archived-note" role="note">{ARCHIVED_NOTE}</p>}
      <DrawerMainSkeleton status={status}/>
    </div>
    : <div className="ny-drawer-main">
      {current && <p className={current.ok ? 'ny-form-success' : 'ny-form-error'} role={current.ok ? 'status' : 'alert'}>{current.text}</p>}
      {archived && <p className="ny-banner ny-archived-note" role="note">{ARCHIVED_NOTE}</p>}
      {status === 'blocked' && <BlockedResolutionBanner detail={detail} canRetry={canRetryCard(me.can.review, status)} mutate={mutate}/>}
      {unavailable && <p className="ny-banner" data-tone="warning" role="status">{task.id ? 'Detail lengkap belum bisa dimuat. Menampilkan ringkasan dari papan.' : 'Hanya ringkasan dari papan yang tersedia untuk tugas ini.'}</p>}
      {checklistFailed && <p className="ny-form-error" role="alert">Checklist belum bisa dimuat. {checklistFailed}</p>}
      {folded ? <>{checklistSection}{result}{instruction}</> : <>{instruction}{result}{checklistSection}</>}
      {task.id && <TaskActivityTabs detail={detail} teamComments={teamComments} commentsLoading={commentsLoading} commentsFailed={commentsFailed} agentName={agentName}
        canComment={me.can.comment && !archived} mutate={mutate}/>}
    </div>

  const archiveCanMe = archiveCan(me)
  return <Dialog variant="sheet" className="ny-task-sheet" onOpenChange={(open) => { if (!open) onClose() }} closeLabel={`Tutup detail ${task.title}`}
    title={untitled ? <><span className="ny-sr-only">{DETAIL_LOADING}</span><Skeleton className="ny-skel-title" width="min(420px, 70%)" height={20}/></> : title}
    dismissible={!dirty} returnFocus={returnFocus}
    eyebrow={<>
      {/* Phones show just "Kembali" (the card's name stays its accessible name and tooltip), so the crumb still fits. */}
      {back && <button type="button" className="ny-link-button ny-back" onClick={goBack} aria-label={`Kembali ke ${back.title}`} title={`Kembali ke ${back.title}`}>
        <ArrowLeft {...CARD_ICON}/>Kembali<span className="ny-back-to"> ke {back.title}</span>
      </button>}
      <span className="ny-crumb" title={breadcrumbOf(task)}>{breadcrumbOf(task)}</span>
    </>}
    meta={task.private ? <Badge icon={<Lock {...CARD_ICON}/>} className="ny-private">Privat</Badge> : undefined}
    actions={untitled
      ? (archiveCanMe.archive || archiveCanMe.delete) && <Skeleton className="ny-skel-header-action" shape="control"/>
      : <CardArchiveActions task={task} status={status} title={title} can={archiveCanMe} mutate={mutate} onNotice={(value) => setNotice({ key, value })} onDeleted={() => (onDeleted ? onDeleted({ ...task, title, status }) : onClose())}/>}>
    <DraftGuard key={key} onChange={setDirty}>
      <div className="ny-drawer-body">
        {compact
          ? <div className="ny-drawer-compact">
            {first
              ? <SummaryBarSkeleton field={assign}/>
              : <PropertySummaryBar task={task} detail={detail} checklist={checklist} checklistLoading={checklistLoading} card={card} people={people} mutate={mutate} canAssign={assign}/>}
            <Accordion title="Properti, Kartu Terkait & Info Agent" className="ny-compact-props">{first ? <RailSkeleton/> : <PropertyRail {...rail} picInSummary/>}</Accordion>
            {main}
          </div>
          : <>{main}<aside className="ny-drawer-rail" aria-label="Properti kartu" aria-busy={first || undefined}>{first ? <RailSkeleton/> : <PropertyRail {...rail}/>}</aside></>}
      </div>
    </DraftGuard>
  </Dialog>
}
