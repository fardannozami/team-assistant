import { useEffect, useState } from 'react'
import { loadSnapshot, mergeRefresh, type RequestState } from '../../../request-state.ts'
import type { Checklist, Task, TaskDetail, TaskDetailSnapshot, TeamComment } from '../../../types.ts'

/** A value that belongs to one card: read for another card it is the fallback, so nothing leaks across cards. */
interface Held<T> { key: string; value: T }
const read = <T>(held: Held<T>, key: string, fallback: T): T => (held.key === key ? held.value : fallback)

/** The team's comments: `loaded` once the first answer came (a failure too, which keeps what was there). */
interface Comments { list: TeamComment[]; loaded: boolean; failed?: string }
const NO_COMMENTS: Comments = { list: [], loaded: false }

/**
 * Everything the drawer reads about one card (NAYA_REDESIGN_RULES.md §4.7): its detail, the team's
 * comments and the human checklist, all with `?board=`. They load again when `version` goes up (after an
 * action), keeping what is on screen meanwhile; a refresh that fails keeps the last good data (stale)
 * instead of blanking the panel. Opening a related card swaps the task under the same drawer: the data of
 * the previous card is never shown for the new one (it starts again from "pending").
 *
 * Each part says whether it is still waiting for its first answer, so the drawer can hold a skeleton in that
 * part only. `settledVersion` is the last `version` whose three reads have all answered: an action waits for it,
 * so its button turns until the card on screen shows the result (never the old state, clickable again).
 */
export function useTaskDetail(task: Pick<Task, 'id' | 'board'>, version: number) {
  const id = task.id
  const key = `${task.board ?? ''}/${id ?? ''}`
  const query = task.board ? `?board=${encodeURIComponent(task.board)}` : ''
  const base = `/api/tasks/${encodeURIComponent(id ?? '')}`
  const pending = { status: 'pending' } as const
  const [detail, setDetail] = useState<Held<RequestState<TaskDetailSnapshot>>>({ key, value: pending })
  const [comments, setComments] = useState<Held<Comments>>({ key, value: NO_COMMENTS })
  const [checklist, setChecklist] = useState<Held<RequestState<Checklist>>>({ key, value: pending })
  const [settled, setSettled] = useState<Held<number>>({ key, value: -1 })

  useEffect(() => {
    if (!id) return
    let active = true
    const reads = [
      loadSnapshot<TaskDetailSnapshot>(`${base}${query}`).then((next) => { if (active) setDetail((held) => ({ key, value: held.key === key ? mergeRefresh(held.value, next) : next })) }),
      loadSnapshot<TeamComment[]>(`${base}/team-comments${query}`).then((next) => {
        if (!active || next.status === 'pending') return
        setComments((held) => {
          const last = read(held, key, NO_COMMENTS)
          return { key, value: next.status === 'ready' ? { list: next.data, loaded: true } : { list: last.list, loaded: true, failed: last.loaded ? undefined : next.message ?? '' } }
        })
      }),
      loadSnapshot<Checklist>(`${base}/checklist${query}`).then((next) => { if (active) setChecklist((held) => ({ key, value: held.key === key ? mergeRefresh(held.value, next) : next })) }),
    ]
    void Promise.allSettled(reads).then(() => { if (active) setSettled({ key, value: version }) })
    return () => { active = false }
  }, [id, key, base, query, version])

  const detailState = read(detail, key, pending)
  const checklistState = read(checklist, key, pending)
  const commentState = read(comments, key, NO_COMMENTS)
  const data: TaskDetail | null = detailState.status === 'ready' && detailState.data.task.availability === 'available' ? detailState.data.task.data : null
  return {
    /** The loaded detail, or null while it loads or when it cannot be read. */
    detail: data,
    /** Still waiting for the first answer (a card with an id). */
    loading: Boolean(id) && detailState.status === 'pending',
    /** No detail to show: no id, a failed request, or an unavailable source. */
    unavailable: !id || detailState.status === 'failed' || (detailState.status === 'ready' && !data),
    teamComments: commentState.list,
    /** The team's comments have not answered yet (a card with an id). */
    commentsLoading: Boolean(id) && !commentState.loaded,
    /** The first read of the comments failed (nothing to show but the reason). */
    commentsFailed: commentState.failed,
    checklist: checklistState.status === 'ready' ? checklistState.data : null,
    /** The checklist has not answered yet (a card with an id). */
    checklistLoading: Boolean(id) && checklistState.status === 'pending',
    checklistFailed: checklistState.status === 'failed' ? checklistState.message : undefined,
    /** The last `version` read in full for this card (-1 before the first). */
    settledVersion: read(settled, key, -1),
  }
}

/** How long an action waits at most for the card to be read again before it lets go of its button. */
export const RELOAD_WAIT_MS = 8_000

/**
 * Actions waiting for the card to be read again after them: `wait(version)` resolves once `release` reaches that
 * version (useTaskDetail's `settledVersion`), when the drawer moves to another card or closes (`release(Infinity)`),
 * or after RELOAD_WAIT_MS, so a read that never answers cannot hold a button forever.
 */
export function createReloadGate(timeout = RELOAD_WAIT_MS) {
  let waiting: { version: number; done: () => void }[] = []
  return {
    wait(version: number): Promise<void> {
      return new Promise((resolve) => {
        const timer = setTimeout(done, timeout)
        function done() { clearTimeout(timer); resolve() }
        waiting.push({ version, done })
      })
    },
    release(upTo: number): void {
      const ready = waiting.filter((entry) => entry.version <= upTo)
      waiting = waiting.filter((entry) => entry.version > upTo)
      for (const entry of ready) entry.done()
    },
  }
}
