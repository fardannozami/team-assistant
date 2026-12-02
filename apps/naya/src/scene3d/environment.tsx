import type { Floor as FloorNumber, OfficeLayout } from '../office3d-layout.ts'
import { Building } from './environment/ground-floor.tsx'
import { Outdoors } from './environment/outdoors.tsx'
import { BuildingShell, UpperFloor } from './environment/upper-floor.tsx'

// The building (floors, walls, windows, furniture) and its surroundings (yard, sidewalk,
// street food, the flag and the road). In the evening (dark theme) the lamps come on. Walls facing the camera are kept low, like a
// cut-away dollhouse, so the inside stays visible from any angle the controls allow.

/** The grounds plus the floor in view: lantai 1 as a cut-away, or lantai 2 on top of the closed building. */
export function Environment({ night = false, layout, floor = 1 }: { night?: boolean; layout: OfficeLayout; floor?: FloorNumber }) {
  return <group>
    {floor === 1 ? <Building night={night} layout={layout}/> : <><BuildingShell night={night} layout={layout}/><UpperFloor night={night} layout={layout}/></>}
    <Outdoors night={night} layout={layout}/>
  </group>
}
