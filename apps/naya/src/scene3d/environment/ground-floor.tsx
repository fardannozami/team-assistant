import { useMemo } from 'react'
import { ARCADES, BEANBAGS, CARROM, COFFEE_TABLE, ENTRANCE_X, GAME_DOOR, GAME_ROOM, GAME_TV, LOUNGE_PARTITION_END_Z, PARTITION_X, PING_PONG, SOFA, type OfficeLayout, TV, type Vec3 } from '../../office3d-layout.ts'
import { AirConditioner, ArcadeCabinet, Armchair, Beanbag, Bookshelf, CafeStool, CarromTable, CoffeeTable, EntranceCanopy, EntranceDoors, Fridge, GalonDispenser, OfficeLight, PantryCounter, PlanterBox, PingPongTable, Plant, RBox, RoundTable, Sofa, Television, WallClock } from '../props.tsx'
import { carpet, tileFloor, woodFloor } from '../textures.ts'
import { MeetingRoom } from './meeting-room.tsx'
import { Floor, Glass, Stairs, Wall, Window } from './parts.tsx'

/** The game room wing: ping-pong, arcade machines, a console corner and a karambol board. */
function GameRoom({ night }: { night: boolean }) {
  const { minX, maxX, minZ, maxZ } = GAME_ROOM
  const floor = useMemo(() => carpet('#3b4170', [3, 3]), [])
  return <group>
    <Floor position={[(minX + maxX) / 2, 0.006, (minZ + maxZ) / 2]} size={[maxX - minX, maxZ - minZ]} map={floor} roughness={0.9}/>
    <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
    <Wall from={[maxX, minZ]} to={[maxX, maxZ]}/>
    <Wall from={[minX, maxZ]} to={[maxX, maxZ]} height={0.55}/>
    <group rotation={[0, -Math.PI / 2, 0]} position={[maxX - 0.14, 1.55, -2.2]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>
    <PingPongTable position={PING_PONG}/>
    {ARCADES.map((position, index) => <ArcadeCabinet key={index} position={position} color={index === 0 ? '#c62828' : '#1d4ed8'}/>)}
    <RBox position={[GAME_TV[0], 0.25, GAME_TV[2] + 0.2]} size={[1.8, 0.5, 0.4]} radius={0.03} color="#1f2328"/>
    <RBox position={[GAME_TV[0] - 0.3, 0.55, GAME_TV[2] + 0.2]} size={[0.36, 0.08, 0.26]} radius={0.02} color="#f2f2f2"/>
    <Television position={[GAME_TV[0], 1.35, GAME_TV[2] + 0.02]}/>
    {BEANBAGS.map((position, index) => <Beanbag key={index} position={position} color={index === 0 ? '#e76f51' : '#2a9d8f'}/>)}
    <CarromTable position={CARROM}/>
    <Plant position={[maxX - 0.5, 0, maxZ - 0.5]} size={0.9}/>
    <AirConditioner position={[(minX + maxX) / 2 - 0.6, 2.3, minZ + 0.125]}/>
    {[[PING_PONG[0], 2.4, PING_PONG[2]], [ARCADES[0][0] + 0.5, 2.4, -3.6], [GAME_TV[0], 2.4, -3.6]].map((position) => <OfficeLight key={position.join(',')} position={position as Vec3} night={night}/>)}
  </group>
}

export function Building({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  const { minX, maxX, minZ, maxZ } = layout.building
  const wood = useMemo(() => woodFloor([4, 4]), [])
  const tiles = useMemo(() => tileFloor([3, 5]), [])
  const rug = useMemo(() => carpet('#5b7c8c', [2, 2]), [])
  const meetingRug = useMemo(() => carpet('#8a4b3c', [2, 2]), [])
  const podRug = useMemo(() => carpet('#4f6a5e', [2, 2]), [])
  const collabRug = useMemo(() => carpet('#c2a46b', [2, 2]), [])
  // A wide office gets more windows along its back wall, between the stock ones.
  const backWindows = [-7, -3.6, 1.4, 6.6, ...Array.from({ length: Math.max(0, Math.floor((-8.7 - (minX + 1.4)) / 3.4)) }, (_, index) => -10.4 - index * 3.4)]
  return <group>
    {/* Floors: parquet everywhere, tiles in the pantry, rugs in the lounge and meeting area */}
    <Floor position={[(minX + maxX) / 2, 0.005, (minZ + maxZ) / 2]} size={[maxX - minX, maxZ - minZ]} map={wood} roughness={0.55}/>
    <Floor position={[8.35, 0.01, 1.4]} size={[2.3, 5.4]} map={tiles} roughness={0.35}/>
    <Floor position={[4.6, 0.012, -2.9]} size={[4.4, 2.8]} map={rug}/>
    <Floor position={[(layout.meetingRoom.minX + layout.meetingRoom.maxX) / 2, 0.012, (layout.meetingRoom.minZ + layout.meetingRoom.maxZ) / 2]} size={[layout.meetingRoom.maxX - layout.meetingRoom.minX - 0.3, layout.meetingRoom.maxZ - layout.meetingRoom.minZ - 0.3]} map={meetingRug}/>
    {/* Desk pods: a rug under each, planters between them */}
    {layout.pods.map((pod) => <Floor key={pod.minX} position={[(pod.minX + pod.maxX) / 2, 0.011, -2.45]} size={[pod.maxX - pod.minX, 4.9]} map={podRug} roughness={0.95}/>)}
    {layout.pods.slice(1).map((pod, index) => {
      const x = (pod.maxX + layout.pods[index].minX) / 2
      return <group key={x}><PlanterBox position={[x, 0, -4.5]} length={0.9} rotation={Math.PI / 2}/><Plant position={[x, 0, -2.3]} size={0.85}/></group>
    })}
    {layout.collab && <CollabCorner collab={layout.collab} rug={collabRug} night={night}/>}
    {/* Full-height back and left walls, low walls towards the camera */}
    <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
    <Wall from={[minX, minZ]} to={[minX, maxZ]}/>
    {/* Right wall: the lounge side opens into the game room through a door, glass above */}
    <Wall from={[maxX, minZ]} to={[maxX, GAME_DOOR.fromZ]} height={1.1}/>
    <Wall from={[maxX, GAME_DOOR.toZ]} to={[maxX, maxZ]} height={1.1}/>
    <Glass x={maxX} fromZ={minZ} toZ={GAME_DOOR.fromZ} bottom={1.1}/>
    <Glass x={maxX} fromZ={GAME_DOOR.toZ} toZ={GAME_ROOM.maxZ} bottom={1.1}/>
    {/* Glass partition that makes the lounge its own room */}
    <Wall from={[PARTITION_X, minZ]} to={[PARTITION_X, LOUNGE_PARTITION_END_Z]} height={0.9}/>
    <Glass x={PARTITION_X} fromZ={minZ} toZ={LOUNGE_PARTITION_END_Z} bottom={0.9}/>
    <Wall from={[minX, maxZ]} to={[4.9, maxZ]} height={0.55}/>
    <Wall from={[6.7, maxZ]} to={[maxX, maxZ]} height={0.55}/>
    {/* The front door: glass sliding doors under a canopy with the Digdaya name */}
    <EntranceDoors position={[ENTRANCE_X, 0, maxZ]}/>
    <EntranceCanopy position={[ENTRANCE_X, 0, maxZ]} depth={0.85} night={night}/>
    {/* Meeting room: glass-topped half walls with a door by the aisle, and a planter row by the lounge */}
    <MeetingRoom layout={layout} night={night}/>
    {[1.3, 2.3, 3.3].map((z) => <Plant key={z} position={[0.9, 0, z]} size={0.8}/>)}
    {/* Windows on the back and left walls */}
    {backWindows.map((x) => <Window key={x} position={[x, 1.55, minZ + 0.14]} night={night}/>)}
    {[-3].map((z) => <group key={z} rotation={[0, Math.PI / 2, 0]} position={[minX + 0.14, 1.55, z]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>)}
    {/* Workspace */}
    <Bookshelf position={[minX + 0.35, 0, -0.9]} rotation={Math.PI / 2}/>
    <Plant position={[minX + 0.5, 0, -4.6]}/>
    <Plant position={[-0.4, 0, -4.7]} size={0.9}/>
    <WallClock position={[-3.6, 2.35, minZ + 0.14]}/>
    {/* Lounge */}
    <Sofa position={SOFA} rotation={Math.PI}/>
    {/* Armchairs sit exactly behind the lounge seats agents use (LOUNGE_SEATS 2 and 3) */}
    <Armchair position={[2.1, 0, -2.9]} rotation={Math.PI / 2} color="#d9784a"/>
    <Armchair position={[7.1, 0, -2.9]} rotation={-Math.PI / 2} color="#3d7fd6"/>
    <CoffeeTable position={COFFEE_TABLE}/>
    <RBox position={[TV[0], 0.3, TV[2]]} size={[1.8, 0.6, 0.45]} radius={0.03} color="#6b4a32"/>
    <Television position={[TV[0], 1.35, minZ + 0.17]}/>
    <Plant position={[2.1, 0, -4.6]}/>
    {/* Pantry: galon dispenser, fridge and counter */}
    <GalonDispenser position={[maxX - 0.45, 0, -0.4]} rotation={-Math.PI / 2}/>
    <Fridge position={[maxX - 0.5, 0, 0.6]} rotation={-Math.PI / 2}/>
    <PantryCounter position={[maxX - 0.45, 0, 2.6]} rotation={-Math.PI / 2}/>
    {/* Split ACs high on the walls */}
    <AirConditioner position={[-5.3, 2.3, minZ + 0.125]}/>
    <AirConditioner position={[TV[0], 2.3, minZ + 0.125]}/>
    <AirConditioner position={[minX + 0.125, 2.3, 2.6]} rotation={Math.PI / 2}/>
    {/* Office lights: suspended cool-white LED bars */}
    {[...layout.desks.map(([x, , z]): Vec3 => [x, 2.4, z + 0.2]),  [(layout.meetingRoom.table.x1 + layout.meetingRoom.table.x2) / 2, 2.4, layout.meetingRoom.table.z] as Vec3, [COFFEE_TABLE[0], 2.4, COFFEE_TABLE[2] + 0.4] as Vec3, [8.2, 2.4, 1.2] as Vec3].map((position) => <OfficeLight key={position.join(',')} position={position} night={night}/>)}
    <Stairs/>
    <GameRoom night={night}/>
  </group>
}

/** Round tables with stools, beanbags and books in the front of a wide workspace. */
function CollabCorner({ collab, rug, night }: { collab: NonNullable<OfficeLayout['collab']>; rug: ReturnType<typeof carpet>; night: boolean }) {
  const { minX, maxX, minZ, maxZ, tables } = collab
  const end = tables.length ? tables[tables.length - 1][0] - 1.6 : maxX
  return <group>
    <Floor position={[(minX + maxX) / 2, 0.011, (minZ + maxZ) / 2 + 0.1]} size={[maxX - minX, maxZ - minZ - 0.4]} map={rug} roughness={0.95}/>
    {tables.map(([x, , z], index) => <group key={x}>
      <RoundTable position={[x, 0, z]}/>
      <CafeStool position={[x - 0.75, 0, z]} color={['#d9784a', '#3d7fd6', '#4f8a4a'][index % 3]}/>
      <CafeStool position={[x + 0.75, 0, z]} color={['#e0a43a', '#d9784a', '#3d7fd6'][index % 3]}/>
      <CafeStool position={[x, 0, z + 0.8]} color={['#4f8a4a', '#e0a43a', '#d9784a'][index % 3]}/>
      <OfficeLight position={[x, 2.4, z]} night={night}/>
    </group>)}
    {/* The far end: beanbags around a low table, books, and plants */}
    {end - minX > 1.8 && <>
      <Beanbag position={[minX + 0.9, 0, maxZ - 1.2]} color="#e76f51"/>
      <Beanbag position={[minX + 0.9, 0, maxZ - 2.4]} color="#2a9d8f"/>
      <Bookshelf position={[minX + 1.2, 0, minZ + 0.35]} rotation={0}/>
    </>}
    <Plant position={[maxX - 0.35, 0, maxZ - 0.45]} size={0.9}/>
    <Plant position={[minX + 0.35, 0, maxZ - 0.45]} size={1.1}/>
  </group>
}
