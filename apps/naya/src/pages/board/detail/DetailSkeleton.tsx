import { Skeleton } from '../../../components/ny-ui/index.ts'
import { reviewFirst } from './detail-model.ts'

// Placeholders for the drawer while it reads a card (§4.6), each shaped like the section it stands for, so the
// real content takes its place without a jump. All of them are aria-hidden: the drawer says "Memuat…" in words
// (a status) and marks the busy part `aria-busy`. The pulse and its reduced-motion stop come from the Skeleton
// primitive; the layout is in ny-detail.css ("Loading").

/** Lines of running text, the last one shorter. */
function Lines({ widths }: { widths: string[] }) {
  return <div className="ny-skel-lines">{widths.map((width, at) => <Skeleton key={at} width={width} height={12}/>)}</div>
}

/** A labelled field on the control scale (a PIC picker, "Setelah review"). */
export function FieldSkeleton({ label = '72px' }: { label?: string }) {
  return <div className="ny-field ny-skel-field" aria-hidden="true"><Skeleton width={label} height={12}/><Skeleton shape="control" width="100%"/></div>
}

/** One checklist item: status badge, title and version; the PIC field and who made it; the decision buttons. */
function ItemSkeleton({ title }: { title: string }) {
  return <li className="ny-item ny-skel-item">
    <div className="ny-item-head"><Skeleton width="112px" height={20}/><Skeleton width={title} height={14}/><Skeleton width="18px" height={12}/></div>
    <div className="ny-item-meta"><FieldSkeleton label="56px"/><Skeleton className="ny-skel-hint" width="78%" height={12}/></div>
    <div className="ny-item-actions"><Skeleton shape="control" width="88px"/><Skeleton shape="control" width="104px"/><Skeleton shape="control" width="88px"/></div>
  </li>
}

/** "Checklist Tim" with two or three items (the heading is the real one: a card in review or done always has it). */
export function ChecklistSkeleton({ items = 3 }: { items?: number }) {
  return <section className="ny-section" aria-hidden="true" data-skeleton="checklist">
    <header className="ny-section-head"><p className="ny-section-title">Checklist Tim</p><Skeleton width="84px" height={20}/></header>
    <ul className="ny-checklist-items">{['46%', '38%', '52%'].slice(0, items).map((width) => <ItemSkeleton key={width} title={width}/>)}</ul>
  </section>
}

/** "Unduh Hasil": its line and a row of format buttons. */
export function DownloadsSkeleton() {
  return <section className="ny-section" aria-hidden="true" data-skeleton="downloads">
    <p className="ny-section-title">Unduh Hasil</p>
    <Skeleton width="62%" height={12}/>
    <div className="ny-button-row"><Skeleton shape="control" width="168px"/><Skeleton shape="control" width="128px"/><Skeleton shape="control" width="176px"/></div>
  </section>
}

/** A few team comments in the Komentar Tim tab. */
export function CommentsSkeleton() {
  return <ul className="ny-timeline" aria-hidden="true" data-skeleton="comments">{['72%', '48%'].map((width) => <li key={width}>
    <div className="ny-timeline-head"><Skeleton width="96px" height={14}/><Skeleton width="64px" height={10}/></div>
    <Skeleton width={width} height={12}/>
  </li>)}</ul>
}

/** The activity tabs: three tabs, the comments banner and a couple of comments. */
function ActivitySkeleton() {
  return <section className="ny-section" aria-hidden="true" data-skeleton="activity">
    <div className="ny-skel-tabs"><Skeleton width="128px" height={14}/><Skeleton width="124px" height={14}/><Skeleton width="80px" height={14}/></div>
    <Skeleton className="ny-skel-banner" width="100%" height={40}/>
    <CommentsSkeleton/>
  </section>
}

/**
 * The main column of a card still loading, in the order it will have (§4.6): the blocked banner first for a blocked
 * card; Checklist, Hasil, then the folded instruction for a card in review or done; else the instruction first.
 */
export function DrawerMainSkeleton({ status }: { status: string }) {
  const instruction = <section className="ny-section" aria-hidden="true">
    <p className="ny-section-title">Instruksi Awal</p>
    <Lines widths={reviewFirst(status) ? ['96%', '58%'] : ['96%', '92%', '88%', '64%']}/>
  </section>
  return <div className="ny-skel-main" data-skeleton="main">
    {status === 'blocked' && <Skeleton className="ny-skel-banner" width="100%" height={112} shape="control"/>}
    {reviewFirst(status)
      ? <>
        <ChecklistSkeleton/>
        <section className="ny-section" aria-hidden="true"><p className="ny-section-title">Hasil Kerja</p><Lines widths={['94%', '98%', '90%', '72%']}/></section>
        {instruction}
      </>
      : instruction}
    <ActivitySkeleton/>
  </div>
}

/** The property rail of a card still loading: Status (badge and steps), PIC, Langkah Berikutnya, Ringkasan. */
export function RailSkeleton() {
  return <div className="ny-rail" aria-hidden="true" data-skeleton="rail">
    <section className="ny-rail-section">
      <p className="ny-rail-title">Status</p>
      <div className="ny-status-row ny-skel-status"><Skeleton width="112px" height={20}/><Skeleton shape="circle" width="14px" height={14}/></div>
      <div className="ny-skel-steps">{['52px', '96px', '56px', '48px'].map((width) => <span key={width} className="ny-skel-row"><Skeleton shape="circle" width="18px" height={18}/><Skeleton width={width} height={10}/></span>)}</div>
    </section>
    <section className="ny-rail-section">
      <p className="ny-rail-title">PIC</p>
      <span className="ny-skel-row"><Skeleton shape="circle" width="28px" height={28}/><Skeleton width="112px" height={14}/><Skeleton width="56px" height={10}/></span>
      <FieldSkeleton/>
    </section>
    <NextStepSkeleton/>
    <section className="ny-rail-section">
      <p className="ny-rail-title">Ringkasan</p>
      <div className="ny-skel-props">{['64px', '56px', '72px', '112px'].map((width, at) => <span key={at} className="ny-skel-row"><Skeleton width="60px" height={10}/><Skeleton width={width} height={12}/></span>)}</div>
    </section>
  </div>
}

/** "Langkah Berikutnya" while the checklist (which holds the plan) loads. */
export function NextStepSkeleton() {
  return <section className="ny-rail-section" aria-hidden="true" data-skeleton="next">
    <p className="ny-rail-title">Langkah Berikutnya</p>
    <FieldSkeleton label="88px"/>
    <Lines widths={['100%', '70%']}/>
  </section>
}

/** Below 1024px: the summary bar (status, PIC, priority, "Ganti PIC") of a card still loading. */
export function SummaryBarSkeleton({ field }: { field: boolean }) {
  return <div className="ny-summary-bar" aria-hidden="true" data-skeleton="summary">
    <div className="ny-summary-line"><Skeleton width="104px" height={20}/><Skeleton shape="circle" width="28px" height={28}/><Skeleton width="96px" height={12}/><Skeleton width="88px" height={12}/></div>
    {field && <div className="ny-field ny-skel-inline-field"><Skeleton width="56px" height={12}/><Skeleton shape="control" width="100%"/></div>}
  </div>
}
