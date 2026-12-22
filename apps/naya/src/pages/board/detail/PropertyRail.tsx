import { Info, Lock } from 'lucide-react'
import { useState } from 'react'
import type { AgentName } from '../../../agent-name.ts'
import { Accordion, Avatar, Badge, CARD_ICON, IconButton, Skeleton, Tooltip, type BadgeTone } from '../../../components/ny-ui/index.ts'
import { avatarTone, TEAM_TONE } from '../../../components/ny-ui/avatar-tone.ts'
import { teamPic } from '../../../checklist-pic.ts'
import { initialsOf } from '../../../design/shell-model.ts'
import { formatDateTime, formatRelative, PRESENCE_LABEL, teamLabel } from '../../../format.ts'
import { pillOf, STAGES, stageOf } from '../../../pipeline.ts'
import type { Checklist, CardSummary, Member, Task, TaskDetail } from '../../../types.ts'
import { statusLabel } from '../../taskboard/task-labels.ts'
import { priorityLine } from '../board-model.ts'
import type { Mutate } from './detail-types.ts'
import { groupLabel, relatedLabel, STATUS_HINT } from './detail-model.ts'
import { FieldSkeleton, NextStepSkeleton } from './DetailSkeleton.tsx'
import { NextStepSection } from './NextStepSection.tsx'
import { PicPicker } from './PicPicker.tsx'

/** An empty field reads as words, never as a dash glyph (R-F2b, final sweep 6B). */
const EMPTY_VALUE = 'Belum ada'

/** The tone of the status badge: who has the card now and whether it needs a person. */
const STATUS_TONE: Record<ReturnType<typeof pillOf>, BadgeTone> = { queue: 'neutral', ai: 'info', review: 'warning', blocked: 'danger', done: 'success' }

/** The card's priority as a coloured dot and its words (the dot is never the only signal). */
export function PriorityValue({ priority }: { priority: number | undefined }) {
  const line = priorityLine(priority)
  return <span className="ny-prio-value"><span className="ny-prio-dot" data-level={line.level} aria-hidden="true"/>{line.label}</span>
}

/** Who is on the card: a person (avatar, name, presence), a whole team, or nobody yet. */
function PicValue({ pic, group, pool, card, people }: { pic: string | null; group: Checklist['group']; pool: Checklist['pool'] | undefined; card: CardSummary | undefined; people: Member[] }) {
  const member = people.find((person) => person.id === pic)
  const name = member?.name ?? card?.picName ?? pic
  if (name) return <span className="ny-pic">
    <Avatar initials={initialsOf(name)} tone={avatarTone(pic ?? name)} size="sm"/>
    <span className="ny-pic-name">{name}</span>
    {member && <span className="ny-presence" data-presence={member.presence}><span className="ny-presence-dot" aria-hidden="true"/>{PRESENCE_LABEL[member.presence]}</span>}
  </span>
  if (group) return <span className="ny-pic"><Avatar initials={group === 'design' ? 'DS' : 'DV'} tone={TEAM_TONE[group]} size="sm" shape="square"/><span className="ny-pic-name">{teamLabel(group)}</span></span>
  return <span className="ny-hint">{pool ? `Belum ada PIC. Dipilih otomatis saat AI selesai.` : 'Belum ada PIC'}</span>
}

/** Where the card is in the flow, Masuk to Selesai (read-only). An archived card is out of it: no step is lit. */
function StageSteps({ status }: { status: string }) {
  const current = status === 'archived' ? -1 : stageOf(status)
  return <ol className="ny-steps" aria-label="Alur tugas">{STAGES.map((stage, index) => <li key={stage.id} data-state={index < current || status === 'done' ? 'past' : index === current ? 'now' : undefined} aria-current={index === current ? 'step' : undefined}>
    <span className="ny-num">{index + 1}</span>{stage.label}
  </li>)}</ol>
}

export interface RailProps {
  task: Task
  detail: TaskDetail | null
  checklist: Checklist | null
  /** The checklist (PIC, plan) has not answered yet: its fields wait as skeletons. */
  checklistLoading?: boolean
  card: CardSummary | undefined
  people: Member[]
  agentName: AgentName
  titleOf: (id: string) => string | undefined
  onOpenTask: (id: string) => void
  mutate: Mutate
  canAssign: boolean
  canPlan: boolean
  isLead: boolean
  /** Below 1024px "Ganti PIC" sits in the summary bar, so the rail inside "Properti" leaves it out. */
  picInSummary?: boolean
}

/**
 * "Ganti PIC": the card's PIC (a person, a whole team, or automatic from the pool). Saves on change: only this
 * field waits ("Menyimpan…", spinner) until the card shows the new PIC; a refusal is said under it.
 */
function ChangePic({ checklist, people, mutate }: Pick<RailProps, 'people' | 'mutate'> & { checklist: Checklist }) {
  const [error, setError] = useState<string>()
  const change = async (pic: string | null) => {
    setError(undefined)
    const result = await mutate('pic', { pic })
    if (!result.ok) setError(result.message)
  }
  return <>
    <PicPicker label="Ganti PIC" value={checklist.pic ?? (checklist.group ? teamPic(checklist.group) : null)} people={people} autoPool={checklist.pool} teams onChange={change}/>
    {error && <p className="ny-form-error" role="alert">{error}</p>}
  </>
}

/**
 * The property rail of the drawer (§4.6), in this order: Status (read-only, with its tooltip), PIC and
 * presence with "Ganti PIC", Langkah Berikutnya, Ringkasan, Kartu Terkait, and the closed accordion
 * "Info Agent & Waktu". On a phone the same content sits in an accordion above the main content.
 */
export function PropertyRail({ task, detail, checklist, checklistLoading = false, card, people, agentName, titleOf, onOpenTask, mutate, canAssign, canPlan, isLead, picInSummary = false }: RailProps) {
  const status = detail?.status ?? task.status
  const pill = pillOf(status)
  const priority = detail?.priority ?? task.priority
  const pic = checklist ? checklist.pic : card?.pic ?? null
  const group = checklist ? checklist.group : card?.group ?? null
  const related: [string, string[]][] = [['Memakai hasil dari', detail?.parents ?? []], ['Hasilnya dipakai oleh', detail?.children ?? []]]
  const times: [string, string | undefined, string | undefined][] = [
    ['Dibuat', detail?.createdAt ? formatRelative(detail.createdAt) : undefined, formatDateTime(detail?.createdAt)],
    ['Dibuat oleh', detail?.createdBy, undefined],
    ['Mulai', detail?.startedAt ? formatRelative(detail.startedAt) : undefined, formatDateTime(detail?.startedAt)],
    ['Selesai', detail?.completedAt ? formatRelative(detail.completedAt) : undefined, formatDateTime(detail?.completedAt)],
  ]
  const assignee = detail?.assignee ?? task.assignee
  return <div className="ny-rail">
    <section className="ny-rail-section" aria-labelledby="ny-rail-status">
      <h3 id="ny-rail-status" className="ny-rail-title">Status</h3>
      <div className="ny-status-row">
        <Badge tone={STATUS_TONE[pill]}>{statusLabel(status)}</Badge>
        <Tooltip content={STATUS_HINT} side="left"><IconButton label="Tentang status"><Info {...CARD_ICON}/></IconButton></Tooltip>
        <span className="ny-sr-only">{STATUS_HINT}</span>
      </div>
      <StageSteps status={status}/>
    </section>

    <section className="ny-rail-section" aria-labelledby="ny-rail-pic">
      <h3 id="ny-rail-pic" className="ny-rail-title">PIC</h3>
      <PicValue pic={pic} group={group} pool={checklist?.pool} card={card} people={people}/>
      {canAssign && !picInSummary && (checklist ? <ChangePic checklist={checklist} people={people} mutate={mutate}/> : checklistLoading && <FieldSkeleton/>)}
    </section>

    {checklist
      ? <NextStepSection checklist={checklist} people={people} canPlan={canPlan} isLead={isLead} canAssign={canAssign} mutate={mutate} onOpenTask={onOpenTask}/>
      : checklistLoading && <NextStepSkeleton/>}

    <section className="ny-rail-section" aria-labelledby="ny-rail-summary">
      <h3 id="ny-rail-summary" className="ny-rail-title">Ringkasan</h3>
      <dl className="ny-props">
        <dt>Prioritas</dt><dd><PriorityValue priority={priority}/></dd>
        <dt>Board</dt><dd>{task.board ?? 'default'}</dd>
        <dt>Grup</dt><dd>{groupLabel(group) ?? 'Tidak ada'}</dd>
        <dt>Visibilitas</dt><dd>{task.private ? <span className="ny-vis"><Lock {...CARD_ICON}/>Privat</span> : 'Terbuka untuk tim'}</dd>
      </dl>
    </section>

    {related.some(([, ids]) => ids.length > 0) && <section className="ny-rail-section" aria-labelledby="ny-rail-related">
      <h3 id="ny-rail-related" className="ny-rail-title">Kartu Terkait</h3>
      {related.filter(([, ids]) => ids.length > 0).map(([label, ids]) => <div key={label} className="ny-related">
        <p className="ny-subtitle">{label}</p>
        <ul className="ny-related-list">{ids.map((id) => <li key={id}><button type="button" className="ny-link-button" onClick={() => onOpenTask(id)}>{relatedLabel(id, titleOf)}</button></li>)}</ul>
      </div>)}
    </section>}

    <Accordion title="Info Agent & Waktu" className="ny-rail-accordion">
      <dl className="ny-props">
        <dt>Agent</dt><dd>{assignee ? agentName(assignee) : 'Menunggu agent'}</dd>
        <dt>Model</dt><dd>{detail?.model ?? EMPTY_VALUE}</dd>
        <dt>Skill</dt><dd>{detail?.skills?.length ? <span className="ny-skills">{detail.skills.map((skill) => <Badge key={skill}>{skill}</Badge>)}</span> : EMPTY_VALUE}</dd>
        {times.map(([label, value, full]) => <div key={label} className="ny-props-pair"><dt>{label}</dt><dd title={full && value ? full : undefined}>{value ?? EMPTY_VALUE}</dd></div>)}
      </dl>
    </Accordion>
  </div>
}

/**
 * Below 1024px (tablet and phone): Status · PIC (with "Ganti PIC" for those who may assign) · Prioritas in a
 * compact bar under the title; the rest of the rail waits in the closed "Properti, Kartu Terkait & Info Agent" accordion.
 */
export function PropertySummaryBar({ task, detail, checklist, checklistLoading = false, card, people, mutate, canAssign }: Pick<RailProps, 'task' | 'detail' | 'checklist' | 'checklistLoading' | 'card' | 'people' | 'mutate' | 'canAssign'>) {
  const status = detail?.status ?? task.status
  return <div className="ny-summary-bar" role="group" aria-label="Ringkasan properti">
    <div className="ny-summary-line">
      <Badge tone={STATUS_TONE[pillOf(status)]}>{statusLabel(status)}</Badge>
      <PicValue pic={checklist ? checklist.pic : card?.pic ?? null} group={checklist ? checklist.group : card?.group ?? null} pool={checklist?.pool} card={card} people={people}/>
      <PriorityValue priority={detail?.priority ?? task.priority}/>
    </div>
    {canAssign && (checklist
      ? <ChangePic checklist={checklist} people={people} mutate={mutate}/>
      : checklistLoading && <div className="ny-field ny-skel-inline-field" aria-hidden="true"><Skeleton width="56px" height={12}/><Skeleton shape="control" width="100%"/></div>)}
  </div>
}
