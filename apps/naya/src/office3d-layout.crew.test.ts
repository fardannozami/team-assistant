import { describe, expect, it } from 'vitest'
import { AISLE_Z, BUILDING, createLayout, DESKS, IDLE_ROUTE, IDLE_STOP_MS, idlePlan, idleStop, MEETING_DOOR_X, MEETING_ROOM_MIN_Z, meetingSeat, walkPath } from './office3d-layout.ts'

describe('office for any crew size', () => {
  it('has one desk per agent and widens the building to the left only when needed', () => {
    expect(createLayout(3).desks).toHaveLength(3)
    expect(createLayout(3).building.minX).toBe(BUILDING.minX)
    expect(createLayout(6).building.minX).toBe(BUILDING.minX)
    const twelve = createLayout(12)
    expect(twelve.desks).toHaveLength(12)
    expect(twelve.building.minX).toBeLessThan(BUILDING.minX)
    expect(new Set(twelve.desks.map((desk) => desk.join(','))).size).toBe(12)
    for (const [x] of twelve.desks) expect(x).toBeGreaterThan(twelve.building.minX + 1)
    // Everything in the gang moves with the wall, and the camera backs off to fit.
    expect(twelve.sideLaneX).toBeLessThan(twelve.building.minX)
    expect(twelve.baksoCart[0]).toBeLessThan(twelve.sideLaneX)
    expect(Math.hypot(...twelve.camera.offset)).toBeGreaterThan(Math.hypot(...createLayout(3).camera.offset))
  })

  it('seats collaborators in the meeting room: one presents at the whiteboard, the rest sit, nobody shares a place', () => {
    for (const [crew, layout] of [[3, createLayout(3)], [12, createLayout(12)]] as const) {
      const room = layout.meetingRoom
      // Room for the whole crew, every one in a place of their own.
      expect(room.seats.filter((seat) => seat.seated).length).toBeGreaterThanOrEqual(crew - 1)
      const places = Array.from({ length: room.seats.length }, (_, index) => meetingSeat(index, layout))
      expect(new Set(places.map((place) => place.position.join(','))).size).toBe(room.seats.length)
      expect(places[0].label).toBe('Presentasi di papan tulis')
      expect(places[0].position[0]).toBeGreaterThan(room.table.x2)
      expect(places.slice(1, 1 + room.seats.filter((seat) => seat.seated).length).every((place) => place.seated)).toBe(true)
      for (const { position: [x, , z] } of places) {
        expect(x).toBeGreaterThan(room.minX)
        expect(x).toBeLessThan(room.maxX)
        expect(z).toBeGreaterThan(room.minZ)
        expect(z).toBeLessThan(room.maxZ)
      }
    }
    // A bigger building has a longer table with more chairs.
    expect(createLayout(12).meetingRoom.seats.filter((seat) => seat.seated).length).toBeGreaterThan(createLayout(3).meetingRoom.seats.filter((seat) => seat.seated).length)
  })

  it('walks into the meeting room through its door, never through its glass wall', () => {
    const layout = createLayout(6)
    for (let index = 0; index < 9; index += 1) {
      const seat = meetingSeat(index, layout)
      const path = [[DESKS[0][0], DESKS[0][2] - 0.75] as [number, number], ...walkPath([DESKS[0][0], DESKS[0][2] - 0.75], [seat.position[0], seat.position[2]], layout)]
      // Where the path crosses the room's aisle-side wall, it is at the door.
      for (let step = 1; step < path.length; step += 1) {
        const [ax, az] = path[step - 1]
        const [bx, bz] = path[step]
        if ((az - MEETING_ROOM_MIN_Z) * (bz - MEETING_ROOM_MIN_Z) < 0) {
          const crossX = ax + ((MEETING_ROOM_MIN_Z - az) / (bz - az)) * (bx - ax)
          expect(Math.abs(crossX - MEETING_DOOR_X)).toBeLessThan(0.45)
        }
      }
    }
  })

  it('never puts two idle agents on the same spot while free spots remain', () => {
    const layout = createLayout(12)
    const seats = Array.from({ length: 12 }, (_, index) => index + 1)
    for (let step = 0; step < IDLE_ROUTE.length; step += 1) {
      const plan = idlePlan(seats, step * IDLE_STOP_MS, layout)
      const spots = seats.map((seat) => plan.get(seat)!.placement.position.join(','))
      expect(new Set(spots).size).toBe(12)
    }
  })
})

describe('a big crew (13 people)', () => {
  const big = createLayout(13)

  it('sits in pods of four desks with walkways between them; the stock office keeps even rows', () => {
    expect(createLayout(6).pods).toEqual([])
    expect(big.pods).toHaveLength(4)
    const backRow = big.desks.slice(0, 7).map(([x]) => x)
    const gaps = backRow.slice(1).map((x, index) => +(backRow[index] - x).toFixed(2))
    // Inside a pod desks keep their pitch; between pods the walkway is wider.
    expect(gaps).toEqual([2.6, 3.7, 2.6, 3.7, 2.6, 3.7])
    for (const [x] of big.desks) expect(big.pods.some((pod) => x > pod.minX && x < pod.maxX)).toBe(true)
  })

  it('turns the front of the wide workspace into a collaboration corner, an idle stop with its own seats', () => {
    expect(createLayout(3).collab).toBeNull()
    const collab = big.collab!
    expect(collab.tables.length).toBeGreaterThanOrEqual(2)
    expect(collab.maxX).toBeLessThan(big.meetingRoom.minX)
    expect(collab.minX).toBeGreaterThan(big.building.minX)
    const stop = big.idleStops.find((item) => item.key === 'kolab')!
    expect(stop.spots).toHaveLength(collab.tables.length * 3)
    expect(new Set(stop.spots.map((spot) => spot.position.join(','))).size).toBe(stop.spots.length)
    for (const { position: [x, , z] } of stop.spots) {
      expect(x > collab.minX && x < collab.maxX && z > AISLE_Z && z < big.building.maxZ).toBe(true)
    }
  })

  it('sends idle people to the collaboration corner only where it exists', () => {
    const visited = (layout: ReturnType<typeof createLayout>) => new Set(Array.from({ length: IDLE_ROUTE.length }, (_, step) => idleStop(1, step * IDLE_STOP_MS, layout).stop.key))
    expect(visited(big).has('kolab')).toBe(true)
    expect(visited(createLayout(3)).has('kolab')).toBe(false)
    // Nine idle people at once still never share a spot.
    const seats = Array.from({ length: 9 }, (_, index) => index + 1)
    for (let step = 0; step < IDLE_ROUTE.length; step += 1) {
      const plan = idlePlan(seats, step * IDLE_STOP_MS, big)
      expect(new Set(seats.map((seat) => plan.get(seat)!.placement.position.join(','))).size).toBe(9)
    }
  })
})
