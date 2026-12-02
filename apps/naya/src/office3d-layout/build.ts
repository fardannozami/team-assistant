import { FLOOR_HEIGHT, GAME_ROOM, MEETING_ROOM_MAX_X, MEETING_ROOM_MIN_Z, MEETING_TABLE_Z, type Vec3 } from './geometry.ts'
import { BASE_MIN_X, BASE_SCENE_WIDTH, BED_ROWS_Z, CAMERA_OFFSET_BASE, COLLAB_TABLE_PITCH, COLLAB_TABLE_Z, DESK_PITCH, DESK_RIGHT_X, DESK_ROWS_Z, MEETING_BACK_LANE_Z, MEETING_FRONT_LANE_Z, MEETING_SEAT_PITCH, MIN_COLLAB_WIDTH, MIN_DESK_COLUMNS, POD_GAP } from './dimensions.ts'
import type { OfficeLayout, Placement } from './model.ts'
import { idleStops } from './spots.ts'

/** The office for a given number of agents: one desk each, and a building wide enough for them. */
export function createLayout(agentCount: number): OfficeLayout {
  const deskCount = Math.max(1, agentCount)
  const columns = Math.max(MIN_DESK_COLUMNS, Math.ceil(deskCount / DESK_ROWS_Z.length))
  // The stock office keeps its even rows; a bigger crew gets pods with walkways between them.
  const podded = columns > MIN_DESK_COLUMNS
  const columnX = (column: number) => DESK_RIGHT_X - column * DESK_PITCH - (podded ? Math.floor(column / 2) * POD_GAP : 0)
  // The back row fills first (right to left), then the front row.
  const desks: Vec3[] = Array.from({ length: deskCount }, (_, index) => {
    const row = index < columns ? 0 : 1
    const column = row === 0 ? index : index - columns
    return [columnX(column), 0, DESK_ROWS_Z[row]]
  })
  const minX = columnX(columns - 1) - 2.3
  const pods = podded ? Array.from({ length: Math.ceil(columns / 2) }, (_, pod) => {
    const right = columnX(pod * 2)
    const left = columnX(Math.min(pod * 2 + 1, columns - 1))
    return { minX: left - 1.15, maxX: right + 1.15 }
  }) : []
  const shift = minX - BASE_MIN_X
  const building = { minX, maxX: 9.5, minZ: -5.2, maxZ: 4.2 }
  const beds: Vec3[] = desks.map(([x], index) => [x, FLOOR_HEIGHT, BED_ROWS_Z[index < columns ? 0 : 1]])
  const baksoCart: Vec3 = [-11.9 + shift, 0, -2.3]
  const kopiBike: Vec3 = [-11.9 + shift, 0, 1.6]
  const sceneMinX = minX - 3.7
  const width = (GAME_ROOM.maxX - sceneMinX) / BASE_SCENE_WIDTH
  // A wide office is framed a little closer (its depth does not grow), and pans to see its ends.
  const scale = width > 1 ? width ** 0.8 : width
  const room = meetingRoom(building, deskCount)
  const collab = collabCorner(building, room)
  return {
    deskCount, building, desks, beds, baksoCart, kopiBike, pods, collab,
    sideLaneX: -10.15 + shift,
    gangCenterX: -11.4 + shift,
    camera: { target: [(sceneMinX + GAME_ROOM.maxX) / 2 - 0.15, 0.6, width > 1 ? -0.4 : 0.2], offset: CAMERA_OFFSET_BASE.map((value) => value * scale) as Vec3 },
    pan: { minX: sceneMinX - 0.3, maxX: 17, minZ: -7, maxZ: 11 },
    idleStops: idleStops(building, baksoCart, kopiBike, beds, collab),
    meetingRoom: room,
  }
}

/** Round tables in the front of the workspace left of the meeting room, when the building is wide enough. */
function collabCorner(building: OfficeLayout['building'], room: OfficeLayout['meetingRoom']): OfficeLayout['collab'] {
  const minX = building.minX + 0.3
  const maxX = room.minX - 0.3
  if (maxX - minX < MIN_COLLAB_WIDTH) return null
  // Tables from the meeting room wall leftwards, leaving the far end for beanbags and books.
  const tables: Vec3[] = []
  for (let x = maxX - 1.7; x - 1.2 > minX + 1.6; x -= COLLAB_TABLE_PITCH) tables.push([x, 0, COLLAB_TABLE_Z])
  return { minX, maxX, minZ: MEETING_ROOM_MIN_Z, maxZ: building.maxZ, tables }
}

/**
 * The meeting room sits in the front of the workspace, by the aisle. Its long table has a chair for
 * every agent but the presenter (at least six), so the room grows with the crew, up to the
 * building's left wall: a TV on a stand at the table's left end, a whiteboard at its right.
 */
function meetingRoom(building: OfficeLayout['building'], agents: number): OfficeLayout['meetingRoom'] {
  const pairs = Math.max(3, Math.ceil((agents - 1) / 2))
  const x2 = -4.7
  const x1 = Math.max(building.minX + 1.6, x2 - (pairs * MEETING_SEAT_PITCH + 0.5))
  const table = { x1, x2, z: MEETING_TABLE_Z }
  const minX = Math.max(building.minX, x1 - 1.4)
  const whiteboard: Vec3 = [-3.75, 0, MEETING_TABLE_Z]
  // The first agent presents at the whiteboard; the others sit along both sides, nearest the
  // door first, alternating sides; any more stand along the lanes.
  const columns: number[] = []
  for (let x = table.x2 - 0.45; x >= table.x1 + 0.35; x -= MEETING_SEAT_PITCH) columns.push(x)
  const seated = columns.flatMap((x): Placement[] => [
    { position: [x, 0, table.z - 0.7], facing: 0, seated: true },
    { position: [x, 0, table.z + 0.7], facing: Math.PI, seated: true },
  ])
  const standing = columns.flatMap((x): Placement[] => [
    { position: [x, 0, MEETING_BACK_LANE_Z], facing: 0, seated: false },
    { position: [x, 0, MEETING_FRONT_LANE_Z], facing: Math.PI, seated: false },
  ])
  const presenter: Placement = { position: [whiteboard[0] - 0.5, 0, table.z], facing: -Math.PI / 2, seated: false, label: 'Presentasi di papan tulis' }
  return { minX, maxX: MEETING_ROOM_MAX_X, minZ: MEETING_ROOM_MIN_Z, maxZ: building.maxZ, table, tv: [x1 - 0.75, 0, table.z], whiteboard, seats: [presenter, ...seated, ...standing] }
}
