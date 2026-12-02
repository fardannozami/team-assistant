import { ARCADES, BALCONY, BALCONY_TABLE, BEANBAGS, FLAG, FLOOR_HEIGHT, HAMMOCK, LESEHAN_TABLE, LOUNGE_SEATS, PING_PONG, STALL_ROTATION, type Vec3 } from './geometry.ts'
import { LOUNGE_FACING } from './dimensions.ts'
import type { IdleStop, OfficeLayout, Placement } from './model.ts'

const spot = (x: number, z: number, facing: number, seated = false, label?: string): Placement => ({ position: [x, 0, z], facing, seated, ...(label ? { label } : {}) })
const upstairs = (x: number, z: number, facing: number, extra: Partial<Placement> = {}): Placement => ({ position: [x, FLOOR_HEIGHT, z], facing, seated: false, ...extra })
/** Lying in a bed: feet at the foot end, head on the pillow by the back wall. */
export const bedSpot = ([x, , z]: Vec3, label?: string): Placement => upstairs(x, z + 0.95, 0, { pose: 'lie', height: 0.5, ...(label ? { label } : {}) })
/** A spot given in a stall's own coordinates (as if unrotated), placed in the world. */
function stallSpot(stall: Vec3, x: number, z: number, facing: number, seated = false): Placement {
  const cos = Math.cos(STALL_ROTATION)
  const sin = Math.sin(STALL_ROTATION)
  return spot(stall[0] + x * cos + z * sin, stall[2] - x * sin + z * cos, facing + STALL_ROTATION, seated)
}

/**
 * Where idle agents spend their time. Each stop has a few spots; idlePlan spreads agents so that
 * no two share a spot while free ones remain.
 */
export function idleStops(building: OfficeLayout['building'], baksoCart: Vec3, kopiBike: Vec3, beds: Vec3[], collab: OfficeLayout['collab']): IdleStop[] {
  const [tableX, , tableZ] = LESEHAN_TABLE
  // Around each round table: on the stools behind and in front of it, facing each other.
  const collabSpots = (collab?.tables ?? []).flatMap(([x, , z]) => [spot(x - 0.75, z, Math.PI / 2, true), spot(x + 0.75, z, -Math.PI / 2, true), spot(x, z + 0.8, Math.PI, true)])
  return [
    ...(collabSpots.length ? [{ key: 'kolab', label: 'Diskusi di pojok kolaborasi', spots: collabSpots }] : []),
    { key: 'tidur', label: 'Tidur', spots: beds.map((bed) => bedSpot(bed)) },
    { key: 'balkon', label: 'Bersantai di balkon', spots: [
      upstairs(BALCONY_TABLE[0] - 0.85, BALCONY_TABLE[2], Math.PI / 2, { seated: true }),
      upstairs(BALCONY_TABLE[0] + 0.85, BALCONY_TABLE[2], -Math.PI / 2, { seated: true }),
      upstairs(HAMMOCK[0] + 0.9, HAMMOCK[2], -Math.PI / 2, { pose: 'lie', height: 0.62, label: 'Tidur siang di hammock' }),
      upstairs(7.9, BALCONY.maxZ - 0.45, 0, { label: 'Menikmati pemandangan dari balkon' }),
    ] },
    { key: 'lesehan', label: 'Lesehan di lantai atas', spots: [[-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2], [0, -0.85, 0], [0, 0.85, Math.PI]].map(([dx, dz, facing]) => upstairs(tableX + dx, tableZ + dz, facing, { pose: 'floor' })) },
    { key: 'lounge', label: 'Bersantai di lounge', spots: LOUNGE_SEATS.map(([x, , z], index) => spot(x, z, LOUNGE_FACING[index], true)) },
    { key: 'galon', label: 'Ambil minum di galon', spots: [spot(8.35, -0.4, Math.PI / 2), spot(8.2, -1.05, 2.2), spot(8.2, 0.3, 1.1)] },
    // On the gerobak's plastic stools, facing the cart.
    { key: 'bakso', label: 'Makan bakso', spots: [stallSpot(baksoCart, 0.5, 1.1, Math.PI, true), stallSpot(baksoCart, -0.3, 1.2, Math.PI, true), stallSpot(baksoCart, 1.3, 0.9, -2.4)] },
    { key: 'dapur', label: 'Di dapur', spots: [spot(8.25, 2.6, Math.PI / 2), spot(8.3, 0.65, Math.PI / 2), spot(8.25, 3.3, Math.PI / 2)] },
    { key: 'kopi', label: 'Ngopi di sepeda kopi', spots: [stallSpot(kopiBike, -0.5, 0.85, Math.PI), stallSpot(kopiBike, 0.5, 0.85, Math.PI), stallSpot(kopiBike, 1.45, 0.3, -Math.PI / 2)] },
    { key: 'game', label: 'Main ping-pong', spots: [spot(PING_PONG[0] - 1.75, PING_PONG[2], Math.PI / 2), spot(PING_PONG[0] + 1.75, PING_PONG[2], -Math.PI / 2), spot(BEANBAGS[0][0], BEANBAGS[0][2], Math.PI, true, 'Main game konsol')] },
    { key: 'arcade', label: 'Main game arcade', spots: [spot(ARCADES[0][0], ARCADES[0][2] + 0.8, Math.PI), spot(ARCADES[1][0], ARCADES[1][2] + 0.8, Math.PI), spot(BEANBAGS[1][0], BEANBAGS[1][2], Math.PI, true, 'Main game konsol')] },
    { key: 'jalan', label: 'Jalan-jalan', spots: [spot(FLAG[0] - 0.8, FLAG[2] + 0.3, Math.PI / 2), spot(building.minX + 0.95, -0.9, -Math.PI / 2), spot(1.3, -4.4, Math.PI)] },
  ]
}
