// Layout of the 3D office: the public entry point. The layout itself lives in ./office3d-layout/
// (fixed geometry, the crew-sized building, idle stops, walking routes and placements).

export * from './office3d-layout/geometry.ts'
export type { IdleAssignment, IdleStop, OfficeLayout, Placement } from './office3d-layout/model.ts'
export { bedSpot } from './office3d-layout/spots.ts'
export { createLayout } from './office3d-layout/build.ts'
export { meetingSeat, placementFor } from './office3d-layout/placement.ts'
export { walkPath, walkPath3 } from './office3d-layout/routes.ts'
export { IDLE_ROUTE, IDLE_STOP_MS, idlePlan, idleStop } from './office3d-layout/idle.ts'
export { BUILDING, clampTarget, DEFAULT_LAYOUT, DESKS, IDLE_STOPS, PAN_BOUNDS, SIDE_LANE_X } from './office3d-layout/defaults.ts'
