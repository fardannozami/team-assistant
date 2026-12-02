import type { OfficeStation } from '../types.ts'
import { LOUNGE_SEATS } from './geometry.ts'
import { LOUNGE_FACING } from './dimensions.ts'
import { DEFAULT_LAYOUT } from './defaults.ts'
import type { OfficeLayout, Placement } from './model.ts'

/** The n-th place in the meeting room (0-based): the whiteboard, then the chairs, then standing room. */
export function meetingSeat(index: number, layout: OfficeLayout = DEFAULT_LAYOUT): Placement {
  const { seats } = layout.meetingRoom
  return seats[index % seats.length]
}

/**
 * Where a station stands: a desk (seat n uses desk n; desks have no names), a place at the
 * meeting table (`meetingIndex` counts the agents already there), or a lounge seat.
 */
export function placementFor(station: OfficeStation, layout: OfficeLayout = DEFAULT_LAYOUT, meetingIndex = 0): Placement {
  const seat = Math.max(station.seat, 1) - 1
  if (station.room === 'Lounge') {
    const [x, y, z] = LOUNGE_SEATS[seat % LOUNGE_SEATS.length]
    return { position: [x, y, z], facing: LOUNGE_FACING[seat % LOUNGE_SEATS.length], seated: true }
  }
  if (station.roomPosition === 'meeting-area') return meetingSeat(meetingIndex, layout)
  const [x, y, z] = layout.desks[seat % layout.desks.length]
  return { position: [x, y, z - 0.75], facing: 0, seated: station.state === 'Working' || station.state === 'Reviewing' }
}
