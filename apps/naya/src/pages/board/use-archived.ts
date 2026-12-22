import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { RefreshContext } from '../../polling.ts'
import { loadSnapshot, mergeRefresh, type RequestState } from '../../request-state.ts'
import { ARCHIVE_LIMIT, type ArchivedSnapshot } from './archive-model.ts'

const PENDING = { status: 'pending' } as const

/**
 * The Arsip column's cards, read only while the column is open (lazy): `GET /api/tasks/archived` once on opening,
 * again every `intervalMs`, when `reloadKey` changes (an archive, restore or delete, or "Segarkan") and on the
 * app's global refresh. A refresh that fails keeps the last list (stale). `drop(board, id)` takes a deleted card off at
 * once, before the next read confirms it. Folded, nothing is requested; opened again, the last list shows
 * until the new one arrives.
 */
export function useArchived(open: boolean, reloadKey: number, intervalMs = 30_000) {
  const [state, setState] = useState<RequestState<ArchivedSnapshot>>(PENDING)
  const [dropped, setDropped] = useState<string[]>([])
  const tick = useContext(RefreshContext)
  // Bumped on every read and when the column folds, so an answer for an older read never lands.
  const generation = useRef(0)

  const load = useCallback(async () => {
    const started = ++generation.current
    const next = await loadSnapshot<ArchivedSnapshot>(`/api/tasks/archived?limit=${ARCHIVE_LIMIT}`)
    if (started !== generation.current) return
    setState((previous) => mergeRefresh(previous, next))
    if (next.status === 'ready') setDropped([])
  }, [])

  useEffect(() => {
    if (!open) {
      generation.current++
      return
    }
    void load()
    const timer = setInterval(() => { void load() }, intervalMs)
    return () => clearInterval(timer)
  }, [open, load, intervalMs, reloadKey, tick])

  const cards = state.status === 'ready' && state.data.tasks.availability === 'available'
    ? state.data.tasks.data.filter((task) => !dropped.includes(`${task.board ?? 'default'}:${task.id}`))
    : []
  return {
    state,
    cards,
    /** The cards could not be read (the request, or Hermes behind it). */
    failed: state.status === 'failed' ? state.message ?? 'Kartu arsip belum bisa dimuat.' : state.status === 'ready' && state.data.tasks.availability !== 'available' ? state.data.tasks.error?.message ?? 'Kartu arsip belum bisa dibaca dari Hermes.' : undefined,
    reload: () => { void load() },
    drop: (board: string | undefined, id: string) => setDropped((keys) => [...keys, `${board ?? 'default'}:${id}`]),
  }
}
