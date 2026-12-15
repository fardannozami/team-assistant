import { useEffect, useState } from 'react'
import { loadSnapshot, mergeRefresh, type RequestState } from '../../../request-state.ts'
import type { Checklist, Task, TaskDetail, TaskDetailSnapshot, TeamComment } from '../../../types.ts'

/** A value that belongs to one card: read for another card it is the fallback, so nothing leaks across cards. */
interface Held<T> { key: string; value: T }
const read = <T>(held: Held<T>, key: string, fallback: T): T => (held.key === key ? held.value : fallback)

/**
 * Everything the drawer reads about one card (NAYA_REDESIGN_RULES.md §4.7): its detail, the team's
 * comments and the human checklist, all with `?board=`. They load again when `version` goes up (after an
 * action), keeping what is on screen meanwhile; a refresh that fails keeps the last good data (stale)
 * instead of blanking the panel. Opening a related card swaps the task under the same drawer: the data of
 * the previous card is never shown for the new one (it starts again from "pending").
 */
export function useTaskDetail(task: Pick<Task, 'id' | 'board'>, version: number) {
  const id = task.id
  const key = `${task.board ?? ''}/${id ?? ''}`
  const query = task.board ? `?board=${encodeURIComponent(task.board)}` : ''
  const base = `/api/tasks/${encodeURIComponent(id ?? '')}`
  const pending = { status: 'pending' } as const
  const [detail, setDetail] = useState<Held<RequestState<TaskDetailSnapshot>>>({ key, value: pending })
  const [comments, setComments] = useState<Held<TeamComment[]>>({ key, value: [] })
  const [checklist, setChecklist] = useState<Held<RequestState<Checklist>>>({ key, value: pending })

  useEffect(() => {
    if (!id) return
    let active = true
    void loadSnapshot<TaskDetailSnapshot>(`${base}${query}`).then((next) => { if (active) setDetail((held) => ({ key, value: held.key === key ? mergeRefresh(held.value, next) : next })) })
    void loadSnapshot<TeamComment[]>(`${base}/team-comments${query}`).then((next) => { if (active && next.status === 'ready') setComments({ key, value: next.data }) })
    void loadSnapshot<Checklist>(`${base}/checklist${query}`).then((next) => { if (active) setChecklist((held) => ({ key, value: held.key === key ? mergeRefresh(held.value, next) : next })) })
    return () => { active = false }
  }, [id, key, base, query, version])

  const detailState = read(detail, key, pending)
  const checklistState = read(checklist, key, pending)
  const data: TaskDetail | null = detailState.status === 'ready' && detailState.data.task.availability === 'available' ? detailState.data.task.data : null
  return {
    /** The loaded detail, or null while it loads or when it cannot be read. */
    detail: data,
    /** Still waiting for the first answer (a card with an id). */
    loading: Boolean(id) && detailState.status === 'pending',
    /** No detail to show: no id, a failed request, or an unavailable source. */
    unavailable: !id || detailState.status === 'failed' || (detailState.status === 'ready' && !data),
    teamComments: read(comments, key, []),
    checklist: checklistState.status === 'ready' ? checklistState.data : null,
    checklistFailed: checklistState.status === 'failed' ? checklistState.message : undefined,
  }
}
