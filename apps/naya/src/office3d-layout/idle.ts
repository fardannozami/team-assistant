import { DEFAULT_LAYOUT } from './defaults.ts'
import type { IdleAssignment, OfficeLayout } from './model.ts'

/** How long an idle agent stays at one stop (walking included). */
export const IDLE_STOP_MS = 32_000
export const IDLE_ROUTE = ['lounge', 'galon', 'kolab', 'balkon', 'game', 'bakso', 'tidur', 'jalan', 'arcade', 'kolab', 'lesehan', 'kopi', 'dapur', 'balkon', 'game', 'tidur']


/**
 * Where each idle agent is at a given time. Purely decorative and deterministic (only the clock
 * and the seats matter, never agent data): each seat starts at a different point of the route, and
 * an agent whose stop is already full moves on along the route, so nobody shares a spot while
 * free ones remain.
 */
export function idlePlan(seats: number[], time: number, layout: OfficeLayout = DEFAULT_LAYOUT, sleepers: number[] = []): Map<number, IdleAssignment> {
  const plan = new Map<number, IdleAssignment>()
  const taken = new Map<string, number>()
  const step = Math.floor(time / IDLE_STOP_MS)
  // The collaboration corner only exists in a wide office; elsewhere the route skips it.
  const route = IDLE_ROUTE.filter((key) => layout.idleStops.some((item) => item.key === key))
  const stopAt = (index: number) => layout.idleStops.find((item) => item.key === route[index % route.length])!
  // Sleepers (when the viewer sends idle agents to bed) stay in bed; they take the first beds.
  const beds = layout.idleStops.find((item) => item.key === 'tidur')!
  for (const seat of [...sleepers].sort((a, b) => a - b)) {
    const used = taken.get('tidur') ?? 0
    taken.set('tidur', used + 1)
    plan.set(seat, { stop: beds, placement: beds.spots[used % beds.spots.length] })
  }
  for (const seat of [...seats].filter((item) => !plan.has(item)).sort((a, b) => a - b)) {
    const start = step + (Math.max(seat, 1) - 1) * 3
    let stop = stopAt(start)
    for (let offset = 0; offset < route.length; offset += 1) {
      const candidate = stopAt(start + offset)
      if ((taken.get(candidate.key) ?? 0) < candidate.spots.length) { stop = candidate; break }
    }
    const used = taken.get(stop.key) ?? 0
    taken.set(stop.key, used + 1)
    plan.set(seat, { stop, placement: stop.spots[used % stop.spots.length] })
  }
  return plan
}

/** One idle agent on its own. */
export function idleStop(seat: number, time: number, layout: OfficeLayout = DEFAULT_LAYOUT): IdleAssignment {
  return idlePlan([seat], time, layout).get(seat)!
}
