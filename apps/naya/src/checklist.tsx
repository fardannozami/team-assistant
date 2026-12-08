import { useEffect, useState } from 'react'
import { apiPost, useMe } from './access.ts'
import { ContinueActions, NextPlanBox } from './checklist-next.tsx'
import { AUTO, teamPic } from './checklist-pic.ts'
import { PicSelect } from './checklist-pic-select.tsx'
import { ChecklistRow } from './checklist-row.tsx'
import { POOL_LABEL, teamLabel } from './format.ts'
import { usePeople } from './people.ts'
import { loadSnapshot, type RequestState } from './request-state.ts'
import type { Checklist } from './types.ts'

// The human half of a card (blueprint v3). The AI drafts until the card reaches review; then each
// item of its checklist is In Progress, Selesai, Feedback (what to fix) or Ditolak (why). The card
// only moves once nobody is still checking, and the notes go back to the agent. PICs are team
// members; "auto" picks the most available member of the card's pool when the AI hands it over,
// and a reviewed card can continue to design or development. A card can also go to a whole team
// (all designers, all developers): everyone in it is notified and may decide.

const OUTCOME_TEXT: Record<string, string> = {
  approve: 'Semua item Selesai. Kartu ditandai selesai.',
  changes: 'Feedback dikirim ke agent. Item kembali ke PIC sebagai versi berikutnya.',
  reject: 'Kartu ditolak. Alasan tercatat sebagai aturan kandidat untuk agent.',
}

export { PicSelect } from './checklist-pic-select.tsx'

/** The card's PIC and checklist, with a decision per item for its PIC (or anyone who may review). */
export function ChecklistPanel({ taskId, board, version, onDone }: { taskId: string; board?: string; version: number; onDone: () => void }) {
  const me = useMe()
  const list = usePeople()
  const [state, setState] = useState<RequestState<Checklist>>({ status: 'pending' })
  const [reload, setReload] = useState(0)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const query = board ? `?board=${encodeURIComponent(board)}` : ''
  const base = `/api/tasks/${encodeURIComponent(taskId)}`
  useEffect(() => {
    let active = true
    void loadSnapshot<Checklist>(`${base}/checklist${query}`).then((next) => { if (active) setState(next) })
    return () => { active = false }
  }, [base, query, version, reload])
  if (!me) return null
  if (state.status === 'failed') return <section className="task-section"><p className="eyebrow">CHECKLIST</p><p className="text-bad small-note">{state.message}</p></section>
  if (state.status !== 'ready') return null
  const checklist = state.data
  const { status, pic, pool, group, items } = checklist
  const open = status === 'review'
  const mayAssign = me.can.review || me.can.instruct
  const done = items.filter((item) => item.status === 'done').length
  const post = async (path: string, body: Record<string, unknown>, success?: string) => {
    setMessage(undefined)
    const result = await apiPost<{ outcome?: string; id?: string }>(`${base}/${path}`, { ...body, ...(board ? { board } : {}) })
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return false }
    const outcome = result.data.outcome
    if (outcome && outcome !== 'wait') { setMessage({ ok: true, text: OUTCOME_TEXT[outcome] }); onDone() }
    if (success) { setMessage({ ok: true, text: success }); onDone() }
    setReload((value) => value + 1)
    return true
  }
  const picName = list.find((person) => person.id === pic)?.name ?? (group ? teamLabel(group) : undefined)
  const myPool = list.find((person) => person.id === me.user.employeeId)?.pool
  return <section className="task-section" aria-label="Checklist manusia">
    <p className="eyebrow">CHECKLIST TIM{items.length ? ` · ${done}/${items.length} SELESAI` : ''}</p>
    {checklist.continuesFrom && <p className="small-note">Lanjutan dari kartu <span className="mono">#{checklist.continuesFrom}</span> yang sudah disetujui Sales/PM.</p>}
    {mayAssign
      ? <PicSelect label="PIC kartu" value={pic ?? (group ? teamPic(group) : null)} people={list} autoPool={pool} teams onChange={(next) => void post('pic', { pic: next === AUTO ? null : next })}/>
      : <p className="small-note">PIC kartu: {picName ?? (pool ? `otomatis (${POOL_LABEL[pool]} yang tersedia)` : 'belum ada')}</p>}
    {group && <p className="small-note">Semua {POOL_LABEL[group]} menerima pemberitahuan WhatsApp dan bisa memutuskan item yang belum punya PIC.</p>}
    {!pic && !group && pool && <p className="small-note">PIC dipilih otomatis saat AI selesai: {POOL_LABEL[pool]} yang santai lebih dulu, lalu yang sedang bekerja.</p>}
    {!items.length && <p className="small-note">Checklist muncul saat AI menyerahkan hasilnya (kolom Review). PIC kartu menerima pemberitahuan WhatsApp.</p>}
    {items.length > 0 && !open && <p className="small-note">{status === 'done' ? 'Kartu sudah selesai.' : 'AI sedang mengerjakan versi berikutnya; keputusan dibuka lagi saat kartu kembali ke Review.'}</p>}
    {items.length > 0 && <ul className="checklist">{items.map((item) => <ChecklistRow
      key={item.id}
      item={item}
      open={open}
      people={list}
      mayAssign={mayAssign}
      mayDecide={(!!me.user.employeeId && item.picEmployeeId === me.user.employeeId) || (!item.picEmployeeId && !!group && group === myPool) || me.can.review}
      onAssign={(next) => void post(`checklist/${encodeURIComponent(item.id)}/pic`, { pic: next })}
      onDecide={(next, note) => post(`checklist/${encodeURIComponent(item.id)}`, { status: next, ...(note ? { note } : {}) })}
    />)}</ul>}
    {open && items.length > 0 && <p className="small-note">Kartu baru maju setelah semua item diputuskan: semua Selesai menutup kartu; Feedback dan Ditolak dikirim ke agent beserta catatannya.</p>}
    {checklist.next && <NextPlanBox
      next={checklist.next}
      people={list}
      canPlan={me.can.instruct}
      isLead={!!me.user.lead && me.user.lead === checklist.next.step}
      onChange={(body) => void post('next', body)}
    />}
    {status === 'done' && mayAssign && !checklist.continuesFrom && checklist.next?.step !== 'none' && <ContinueActions checklist={checklist} onContinue={(step, note, repo) => post('continue', { step, ...(note.trim() ? { note } : {}), ...(repo ? { githubRepo: repo } : {}) }, `Kartu baru dibuat untuk ${POOL_LABEL[step]}. AI menyusun requirement-nya dulu.${repo ? ' Developer-nya diundang ke repo GitHub saat kartu sampai ke dia.' : ''}`)}/>}
    {message && <p className={message.ok ? 'form-success' : 'form-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
  </section>
}
