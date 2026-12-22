import { Info, Send } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { withImageMarkers } from '@repo/shared/naya-images'
import type { AgentName } from '../../../agent-name.ts'
import { Button, CONTROL_ICON, Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ny-ui/index.ts'
import { formatDateTime, formatRelative } from '../../../format.ts'
import { useImageAttachments } from '../../../image-attachments.ts'
import { Markdown } from '../../../markdown.tsx'
import type { TaskDetail, TeamComment } from '../../../types.ts'
import { commentText } from '../../taskboard/task-labels.ts'
import { AttachImages } from './AttachImages.tsx'
import { COMMENT_DONE, COMMENTS_BANNER, eventDetailText, eventLabel, runLabel } from './detail-model.ts'
import { CommentsSkeleton } from './DetailSkeleton.tsx'
import { useDraft } from './draft-context.ts'
import type { Mutate, Notice } from './detail-types.ts'

/**
 * Three tabs under the main content (§4.6): Komentar Tim (people only; the banner saying so is always
 * there), Catatan Agent (what the agent wrote on the card) and Riwayat (Hermes events and agent runs,
 * rendered here for the first time: G-17). Radix Tabs: arrow keys, Home/End, roving focus.
 * Until the team's comments have answered, their tab holds a skeleton (and its count a placeholder), not "Belum ada".
 */
export function TaskActivityTabs({ detail, teamComments, commentsLoading = false, commentsFailed, agentName, canComment, mutate }: {
  detail: TaskDetail | null
  teamComments: TeamComment[]
  commentsLoading?: boolean
  /** The first read of the comments failed: the reason, shown instead of "Belum ada komentar." */
  commentsFailed?: string
  agentName: AgentName
  canComment: boolean
  mutate: Mutate
}) {
  const notes = detail?.comments ?? []
  const events = detail?.events ?? []
  const runs = detail?.runs ?? []
  return <section className="ny-section ny-activity" aria-label="Aktivitas kartu">
    <Tabs defaultValue="komentar">
      <TabsList aria-label="Aktivitas kartu">
        <TabsTrigger value="komentar">Komentar Tim {commentsLoading
          ? <span className="ny-tab-badge ny-num" data-loading aria-hidden="true">0</span>
          : <span className="ny-tab-badge ny-num">{teamComments.length}</span>}</TabsTrigger>
        <TabsTrigger value="catatan">Catatan Agent <span className="ny-tab-badge ny-num">{notes.length}</span></TabsTrigger>
        <TabsTrigger value="riwayat">Riwayat <span className="ny-tab-badge ny-num">{events.length + runs.length}</span></TabsTrigger>
      </TabsList>
      <TabsContent value="komentar">
        <p className="ny-banner" data-tone="info" role="note"><Info {...CONTROL_ICON}/><span>{COMMENTS_BANNER}</span></p>
        {commentsLoading
          ? <div aria-busy="true"><span className="ny-sr-only" role="status">Memuat komentar tim…</span><CommentsSkeleton/></div>
          : teamComments.length === 0
            ? commentsFailed !== undefined
              ? <p className="ny-form-error" role="alert">Komentar tim belum bisa dimuat.{commentsFailed ? ` ${commentsFailed}` : ''}</p>
              : <p className="ny-hint">Belum ada komentar.</p>
            : <ul className="ny-timeline">{teamComments.map((comment) => <li key={comment.id}>
          <div className="ny-timeline-head"><b>{comment.author}</b><small title={formatDateTime(comment.createdAt)}>{formatRelative(comment.createdAt)}</small></div>
          <Markdown className="md-compact" text={comment.body}/>
        </li>)}</ul>}
        {canComment && <CommentForm mutate={mutate}/>}
      </TabsContent>
      <TabsContent value="catatan">
        {notes.length === 0 ? <p className="ny-hint">Belum ada catatan dari agent.</p> : <ul className="ny-timeline">{notes.map((comment, index) => <li key={index}>
          <div className="ny-timeline-head"><b>{agentName(comment.author)}</b><small title={formatDateTime(comment.createdAt)}>{formatRelative(comment.createdAt)}</small></div>
          <Markdown className="md-compact" text={commentText(comment.body)}/>
        </li>)}</ul>}
      </TabsContent>
      <TabsContent value="riwayat">
        {events.length === 0 && runs.length === 0 && <p className="ny-hint">Belum ada riwayat.</p>}
        {events.length > 0 && <>
          <h4 className="ny-subtitle">Kejadian</h4>
          <ol className="ny-history">{events.map((event, index) => {
            const detailText = eventDetailText(event.kind, event.detail, agentName)
            return <li key={index}>
              <span className="ny-history-kind">{eventLabel(event.kind)}</span>
              {detailText && <span className="ny-history-detail">{detailText}</span>}
              <small title={formatDateTime(event.createdAt)}>{event.createdAt ? formatRelative(event.createdAt) : ''}</small>
            </li>
          })}</ol>
        </>}
        {runs.length > 0 && <>
          <h4 className="ny-subtitle">Pengerjaan agent</h4>
          <ul className="ny-history ny-runs">{runs.map((run) => <li key={run.id}>
            <span className="ny-history-kind">{run.profile ? agentName(run.profile) : 'Agent'}</span>
            <span className="ny-history-detail">{[runLabel(run.status), run.outcome && run.outcome !== run.status ? runLabel(run.outcome) : undefined].filter(Boolean).join(' · ')}</span>
            {run.summary && <span className="ny-history-detail">{run.summary}</span>}
            {run.error && <pre className="ny-blocked-error">{run.error}</pre>}
            <small title={formatDateTime(run.startedAt)}>{run.startedAt ? `mulai ${formatRelative(run.startedAt)}` : ''}{run.endedAt ? ` · selesai ${formatRelative(run.endedAt)}` : ''}</small>
          </li>)}</ul>
        </>}
      </TabsContent>
    </Tabs>
  </section>
}

/** A comment for the team (`POST …/team-comments`); the agent never reads it, so revisions go through Feedback. */
function CommentForm({ mutate }: { mutate: Mutate }) {
  const ids = useId()
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const images = useImageAttachments()
  useDraft('comment', Boolean(comment.trim() || images.ids.length))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!comment.trim()) return
    setBusy(true)
    setNotice(undefined)
    const result = await mutate('team-comments', { note: withImageMarkers(comment, images.ids) })
    setBusy(false)
    if (!result.ok) { setNotice({ ok: false, text: result.message }); return }
    setNotice({ ok: true, text: COMMENT_DONE })
    setComment('')
    images.clear()
  }
  return <form className="ny-form ny-comment-form" onSubmit={submit}>
    <div className="ny-field">
      <label className="ny-label" htmlFor={`${ids}-comment`}>Komentar untuk tim</label>
      <textarea id={`${ids}-comment`} className="ny-textarea" value={comment} onChange={(event) => setComment(event.target.value)} onPaste={images.onPaste} maxLength={3600} rows={3}
        placeholder="mis. @Rina tolong cek harga di slide 3 sebelum disetujui" readOnly={busy} data-locked={busy || undefined}/>
      <span className="ny-hint">Untuk revisi ke agent, pakai Feedback di checklist.</span>
    </div>
    <AttachImages attachments={images} disabled={busy}/>
    <div className="ny-form-actions ny-form-actions--start">
      <Button type="submit" icon={<Send {...CONTROL_ICON}/>} loading={busy} loadingLabel="Mengirim…" disabled={images.busy || !comment.trim()}>Kirim komentar</Button>
    </div>
    {notice && <p className={notice.ok ? 'ny-form-success' : 'ny-form-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
  </form>
}
