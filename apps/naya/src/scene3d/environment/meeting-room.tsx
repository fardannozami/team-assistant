import { MEETING_DOOR_X, type OfficeLayout } from '../../office3d-layout.ts'
import { LongTable, OfficeChair, Plant, RBox, Television, Whiteboard } from '../props.tsx'
import { Glass, GlassAlongX, Wall, WALL_HEIGHT, WALL_TOP } from './parts.tsx'

/** The meeting room: long table and chairs, a TV showing a slide on the left wall, a whiteboard. */
export function MeetingRoom({ layout, night }: { layout: OfficeLayout; night: boolean }) {
  const { minX, maxX, minZ, maxZ, table, tv, whiteboard, seats } = layout.meetingRoom
  const door = { from: MEETING_DOOR_X - 0.45, to: MEETING_DOOR_X + 0.45 }
  const chairs = seats.filter((seat) => seat.seated)
  return <group>
    {/* Right wall towards the lounge side, and the aisle-side wall with its door */}
    <Wall from={[maxX, minZ]} to={[maxX, maxZ]} height={0.9}/>
    <Glass x={maxX} fromZ={minZ} toZ={maxZ} bottom={0.9}/>
    {/* Its own left wall when the room is narrower than the building */}
    {minX > layout.building.minX + 0.1 && <><Wall from={[minX, minZ]} to={[minX, maxZ]} height={0.9}/><Glass x={minX} fromZ={minZ} toZ={maxZ} bottom={0.9}/></>}
    <Wall from={[minX, minZ]} to={[door.from, minZ]} height={0.9}/>
    <Wall from={[door.to, minZ]} to={[maxX, minZ]} height={0.9}/>
    <GlassAlongX z={minZ} fromX={minX} toX={door.from} bottom={0.9}/>
    <GlassAlongX z={minZ} fromX={door.to} toX={maxX} bottom={0.9}/>
    <RBox position={[MEETING_DOOR_X, WALL_HEIGHT - 0.15, minZ]} size={[0.95, 0.1, 0.12]} radius={0.02} color={WALL_TOP}/>
    <LongTable position={[(table.x1 + table.x2) / 2, 0, table.z]} length={table.x2 - table.x1}/>
    {chairs.map(({ position: [x, , z], facing }) => <OfficeChair key={`${x},${z}`} position={[x, 0, z]} rotation={facing}/>)}
    {/* TV on a stand at the table's left end, showing a slide */}
    <group position={[tv[0], 0, tv[2]]} rotation={[0, Math.PI / 2, 0]}>
      <RBox position={[0, 0.03, 0]} size={[0.9, 0.05, 0.5]} radius={0.02} color="#2a2f33"/>
      <RBox position={[0, 0.75, -0.08]} size={[0.1, 1.45, 0.08]} radius={0.02} color="#3a3f44" metalness={0.5}/>
      <group position={[0, 1.45, 0]}>
      <Television position={[0, 0, 0]}/>
      <RBox position={[0, 0.36, 0.05]} size={[1.6, 0.14, 0.004]} radius={0.004} color="#f4f1ea" emissive="#f4f1ea" emissiveIntensity={night ? 0.8 : 0.3} shadow={false}/>
      {[0.25, 0.45, 0.32, 0.6].map((height, index) => <RBox key={index} position={[-0.45 + index * 0.3, -0.38 + height / 2, 0.05]} size={[0.18, height, 0.004]} radius={0.004} color={['#e9c46a', '#2a9d8f', '#e76f51', '#8fd18a'][index]} emissive={['#e9c46a', '#2a9d8f', '#e76f51', '#8fd18a'][index]} emissiveIntensity={night ? 0.7 : 0.25} shadow={false}/>)}
      </group>
    </group>
    <Whiteboard position={whiteboard} rotation={-Math.PI / 2}/>
    <Plant position={[maxX - 0.4, 0, maxZ - 0.45]} size={0.8}/>
  </group>
}
