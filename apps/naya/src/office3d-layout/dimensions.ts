import { STAIRS, type Vec3 } from './geometry.ts'

// Sizes and lanes used only inside the layout modules (not part of the public layout API).

/** Walking lanes inside the meeting room: behind the aisle-side chairs and behind the front ones. */
export const MEETING_BACK_LANE_Z = 1.45
export const MEETING_FRONT_LANE_Z = 3.95
export const MEETING_SEAT_PITCH = 0.8
export const LOUNGE_FACING = [Math.PI, Math.PI / 2, -Math.PI / 2]
/** Where agents step on and off the stairs on each floor. */
export const STAIRS_FOOT: [number, number] = [5.2, STAIRS.z]
export const STAIRS_HEAD: [number, number] = [1.3, STAIRS.z]
export const BALCONY_LANE_Z = 5
/** Beds stand above the desk columns, in two rows with their heads to the back wall. */
export const BED_ROWS_Z = [-4.1, -1.6]

/** Hot desking: one unlabeled desk per agent, in two rows that grow to the left. */
export const DESK_RIGHT_X = -2
export const DESK_PITCH = 2.6
export const DESK_ROWS_Z = [-3.5, -1]
export const MIN_DESK_COLUMNS = 3
/** A bigger crew sits in pods of two columns (four desks), with a wider walkway between pods. */
export const POD_GAP = 1.1
/** The collaboration corner fills the front of the workspace left of the meeting room once it is at least this wide. */
export const MIN_COLLAB_WIDTH = 4.5
export const COLLAB_TABLE_Z = 2.65
export const COLLAB_TABLE_PITCH = 3
/** The stock building (up to six agents) and the scene width the camera is framed for. */
export const BASE_MIN_X = -9.5
export const BASE_SCENE_WIDTH = 28.7
export const CAMERA_OFFSET_BASE: Vec3 = [-3.9, 15.2, 18.8]
