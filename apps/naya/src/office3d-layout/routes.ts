import { AISLE_Z, BALCONY, BALCONY_DOOR, ENTRANCE_X, FLOOR_HEIGHT, floorOf, GAME_LANE_Z, GAME_ROOM, LOUNGE_LANE_X, MEETING_DOOR_X, PARTITION_X, SIDEWALK_Z, STAIRS, type Floor, type Vec3 } from './geometry.ts'
import { BALCONY_LANE_Z, DESK_PITCH, MEETING_BACK_LANE_Z, MEETING_FRONT_LANE_Z, STAIRS_FOOT, STAIRS_HEAD } from './dimensions.ts'
import { DEFAULT_LAYOUT } from './defaults.ts'
import type { OfficeLayout } from './model.ts'

const inGameRoom = ([x, z]: [number, number]) => x > GAME_ROOM.minX && x < GAME_ROOM.maxX && z > GAME_ROOM.minZ && z < GAME_ROOM.maxZ
const inLounge = ([x, z]: [number, number]) => x > 1.5 && x < 7.8 && z < -0.6

/**
 * Waypoints from one spot to another, so agents walk around furniture instead of through it:
 * inside along the aisle (lounge spots via the lounge lane), in or out through the entrance,
 * along the sidewalk, and up the gang's lane to the street food. The last point is always the
 * destination.
 */
export function walkPath(from: [number, number], to: [number, number], layout: OfficeLayout = DEFAULT_LAYOUT): [number, number][] {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.3) return [to]
  return simplify(from, groundRoute(from, to, layout), to)
}

function groundRoute(from: [number, number], to: [number, number], layout: OfficeLayout): [number, number][] {
  const { building, sideLaneX } = layout
  const outside = (point: [number, number]) => point[1] > building.maxZ || point[0] < building.minX || (point[0] > building.maxX && !inGameRoom(point))
  const inGang = ([x]: [number, number]) => x < building.minX
  const route: [number, number][] = [from]
  const room = layout.meetingRoom
  const inMeetingRoom = ([x, z]: [number, number]) => x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ
  // In the meeting room: along the lane behind the chairs (or past the table's end) to the door.
  const meetingExit = ([x, z]: [number, number]): [number, number][] => x > room.table.x2 ? [[MEETING_DOOR_X, z], [MEETING_DOOR_X, AISLE_Z]]
    : z > room.table.z ? [[x, MEETING_FRONT_LANE_Z], [MEETING_DOOR_X, MEETING_FRONT_LANE_Z], [MEETING_DOOR_X, AISLE_Z]]
      : [[x, MEETING_BACK_LANE_Z], [MEETING_DOOR_X, MEETING_BACK_LANE_Z], [MEETING_DOOR_X, AISLE_Z]]
  const toAisle = (point: [number, number]): [number, number][] => inGameRoom(point) ? [[point[0], GAME_LANE_Z], [LOUNGE_LANE_X, GAME_LANE_Z], [LOUNGE_LANE_X, AISLE_Z]]
    : inLounge(point) ? [[LOUNGE_LANE_X, point[1]], [LOUNGE_LANE_X, AISLE_Z]] : inMeetingRoom(point) ? meetingExit(point) : [[point[0], AISLE_Z]]
  const toSidewalk = (point: [number, number]): [number, number][] => inGang(point) ? [[sideLaneX, point[1]], [sideLaneX, SIDEWALK_Z]] : [[point[0], SIDEWALK_Z]]
  if (!outside(from) && !outside(to)) {
    route.push(...toAisle(from), ...toAisle(to).reverse())
  } else if (inGang(from) && inGang(to)) {
    route.push([sideLaneX, from[1]], [sideLaneX, to[1]])
  } else if (outside(from) && outside(to)) {
    route.push(...toSidewalk(from), ...toSidewalk(to).reverse())
  } else if (outside(to)) {
    route.push(...toAisle(from), [ENTRANCE_X, AISLE_Z], [ENTRANCE_X, SIDEWALK_Z], ...toSidewalk(to).reverse())
  } else {
    route.push(...toSidewalk(from), [ENTRANCE_X, SIDEWALK_Z], [ENTRANCE_X, AISLE_Z], ...toAisle(to).reverse())
  }
  route.push(to)
  return route
}

/** Waypoints on lantai 2: along its aisle, into the bedroom between the bed columns, and out
 * through the sliding door onto the balcony. */
function upperRoute(from: [number, number], to: [number, number], layout: OfficeLayout): [number, number][] {
  const onBalcony = ([, z]: [number, number]) => z > BALCONY.minZ
  const doorX = (BALCONY_DOOR.fromX + BALCONY_DOOR.toX) / 2
  const inBedroom = ([x, z]: [number, number]) => x < PARTITION_X && z < -0.3
  // Beds share columns, so the back row is reached through the gap beside its column.
  const gapX = (x: number) => Math.min(x + DESK_PITCH / 2, PARTITION_X - 0.3)
  const toAisle = (point: [number, number]): [number, number][] => onBalcony(point) ? [[point[0], BALCONY_LANE_Z], [doorX, BALCONY_LANE_Z], [doorX, AISLE_Z]]
    : inBedroom(point) ? [[gapX(point[0]), point[1]], [gapX(point[0]), AISLE_Z]] : [[point[0], AISLE_Z]]
  void layout
  return [from, ...toAisle(from), ...toAisle(to).reverse(), to]
}

/**
 * Waypoints between any two spots, on either floor (y is the floor height). Changing floors goes
 * by the stairs: along the floor to the foot (or head) of the stairs, up (or down) them, and on.
 */
export function walkPath3(from: Vec3, to: Vec3, layout: OfficeLayout = DEFAULT_LAYOUT): Vec3[] {
  const flat = ([x, , z]: Vec3): [number, number] => [x, z]
  const at = (y: number) => ([x, z]: [number, number]): Vec3 => [x, y, z]
  const fromFloor = floorOf(from)
  const toFloor = floorOf(to)
  const route = (floor: Floor, a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3 ? [b]
    : simplify(a, floor === 1 ? groundRoute(a, b, layout) : upperRoute(a, b, layout), b)
  if (fromFloor === toFloor) return route(fromFloor, flat(from), flat(to)).map(at(fromFloor === 1 ? 0 : FLOOR_HEIGHT)).map((point, index, all) => index === all.length - 1 ? to : point)
  const stairs: Vec3[] = [[STAIRS.lowX, 0, STAIRS.z], [STAIRS.highX, FLOOR_HEIGHT, STAIRS.z]]
  const up = fromFloor === 1
  return [
    ...route(fromFloor, flat(from), up ? STAIRS_FOOT : STAIRS_HEAD).map(at(up ? 0 : FLOOR_HEIGHT)),
    ...(up ? stairs : [...stairs].reverse()),
    ...route(toFloor, up ? STAIRS_HEAD : STAIRS_FOOT, flat(to)).map(at(up ? FLOOR_HEIGHT : 0)).slice(0, -1),
    to,
  ]
}

function simplify(from: [number, number], route: [number, number][], to: [number, number]): [number, number][] {
  // Drop waypoints that do not move the agent somewhere new, then any middle point of three on
  // one straight line (so going out to the aisle and straight back becomes one straight walk).
  const points: [number, number][] = [from]
  for (const point of route.slice(1)) {
    const last = points[points.length - 1]
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) > 0.2) points.push(point)
  }
  const aligned = (a: [number, number], b: [number, number], c: [number, number]) => (Math.abs(a[0] - b[0]) < 0.01 && Math.abs(b[0] - c[0]) < 0.01) || (Math.abs(a[1] - b[1]) < 0.01 && Math.abs(b[1] - c[1]) < 0.01)
  for (let index = 1; index < points.length - 1;) {
    if (aligned(points[index - 1], points[index], points[index + 1])) points.splice(index, 1)
    else index += 1
  }
  const path = points.slice(1)
  if (path.length === 0 || path[path.length - 1] !== to) path.push(to)
  return path
}
