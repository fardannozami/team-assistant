import { useMemo } from 'react'
import { FLAG, STALL_ROTATION, type OfficeLayout, TV } from '../../office3d-layout.ts'
import { AcOutdoorUnit, BoomGate, Fence, FlagPole, Gerobak, GuardPost, KopiSepeda, Satpam, Scooter, SignPylon, StreetLamp, Tree, Vendor } from '../props.tsx'
import { asphalt, grass, pavingStones } from '../textures.ts'
import { Floor } from './parts.tsx'

/** The front fence runs along the road; the gate lines up with the entrance path. */
const FENCE_Z = 9.75
const GATE = { fromX: 4.3, toX: 7.5 }

export function Outdoors({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  // How far the building grew to the left for a larger crew; the grounds grow with it.
  const shift = layout.building.minX + 9.5
  const lawn = useMemo(() => grass([14, 12]), [])
  const road = useMemo(() => asphalt([8, 1]), [])
  const sidewalk = useMemo(() => pavingStones([14, 2]), [])
  const gang = useMemo(() => pavingStones([2, 5]), [])
  return <group>
    <Floor position={[shift / 2, -0.02, 2]} size={[60 - shift, 44]} map={lawn} roughness={1}/>
    <Floor position={[shift / 2, -0.005, 7.1]} size={[34 - shift, 5]} map={sidewalk} roughness={0.9}/>
    <Floor position={[shift / 2, -0.01, 12.1]} size={[60 - shift, 5]} map={road} roughness={0.95}/>
    {/* Path from the entrance through the forecourt to the gate */}
    <Floor position={[5.8, 0, 4.7]} size={[1.8, 1]} map={sidewalk}/>
    <Floor position={[5.9, 0.004, 9.7]} size={[GATE.toX - GATE.fromX, 0.6]} map={road} roughness={0.95}/>
    {/* Merah Putih by the entrance */}
    <FlagPole position={FLAG}/>
    {/* The front fence along the road, with the gate (portal raised), the pos satpam and the name pylon */}
    <Fence fromX={shift - 17} toX={GATE.fromX} z={FENCE_Z}/>
    <Fence fromX={GATE.toX} toX={17} z={FENCE_Z}/>
    <BoomGate position={[GATE.toX - 0.1, 0, FENCE_Z - 0.35]} length={GATE.toX - GATE.fromX - 0.3}/>
    <GuardPost position={[9.1, 0, 8.55]} night={night}/>
    <Satpam position={[7.2, 0, 8.9]} rotation={-0.25}/>
    <SignPylon position={[2.4, 0, 8.9]} night={night}/>
    {/* Motor parking on the forecourt */}
    {[['#c0392b', 10.7], ['#1f4fd8', 11.5], ['#2b2f36', 12.3], ['#f2f2ee', 13.1]].map(([color, x]) => <Scooter key={x as number} position={[x as number, 0, 6.9]} rotation={Math.PI / 2} color={color as string}/>)}
    {/* The gang (alley) left of the building, with the street food out of the main view */}
    <Floor position={[layout.gangCenterX, -0.008, -0.4]} size={[3.6, 10]} map={gang} roughness={0.9}/>
    <group position={layout.baksoCart} rotation={[0, STALL_ROTATION, 0]}>
      <Gerobak position={[0, 0, 0]} night={night}/>
      <Vendor position={[-1.6, 0, 0]} rotation={Math.PI / 2} shirt="#f1f1ec" hat="peci"/>
    </group>
    <group position={layout.kopiBike} rotation={[0, STALL_ROTATION, 0]}>
      <KopiSepeda position={[0, 0, 0]} night={night}/>
      <Vendor position={[-1.35, 0, -0.1]} rotation={Math.PI / 2} shirt="#2f6d8f" hat="cap"/>
    </group>
    {/* AC outdoor units behind the building */}
    <AcOutdoorUnit position={[-5.3, 0, layout.building.minZ - 0.45]} rotation={Math.PI}/>
    <AcOutdoorUnit position={[TV[0] - 1.6, 0, layout.building.minZ - 0.45]} rotation={Math.PI}/>
    <StreetLamp position={[-8, 0, 9.3]} night={night}/>
    <StreetLamp position={[4, 0, 9.3]} night={night}/>
    {[[-12.8 + shift, -7.4, 1.3], [13.5, -7.2, 1.2], [-14.8 + shift, 2.6, 1.1], [18.6, 4.8, 1.3], [-10.5 + shift, 7.5, 1], [12, 8, 1.1], [-2, -8.5, 1.2], [6, -8, 1.1]].map(([x, z, size]) => <Tree key={`${x}${z}`} position={[x, 0, z]} size={size}/>)}
  </group>
}
