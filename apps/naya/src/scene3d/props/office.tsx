import { useMemo } from 'react'
import type { Vec3 } from '../../office3d-layout.ts'
import { screenTexture } from '../textures.ts'
import { Cyl, Group, RBox } from './primitives.tsx'

// ---------------------------------------------------------------------------
// Office furniture

export function OfficeChair({ position, rotation = 0, color = '#2f3a44' }: { position: Vec3; rotation?: number; color?: string }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.48, 0]} size={[0.52, 0.09, 0.5]} radius={0.04} color={color} roughness={0.9}/>
    <RBox position={[0, 0.85, -0.23]} size={[0.5, 0.6, 0.07]} radius={0.04} color={color} roughness={0.9}/>
    <Cyl position={[0, 0.25, 0]} radius={0.035} height={0.42} color="#8b9297" metalness={0.6} roughness={0.3}/>
    {[0, 1, 2, 3, 4].map((spoke) => <RBox key={spoke} position={[Math.sin((spoke / 5) * Math.PI * 2) * 0.2, 0.05, Math.cos((spoke / 5) * Math.PI * 2) * 0.2]} rotation={[0, (spoke / 5) * Math.PI * 2, 0]} size={[0.05, 0.04, 0.42]} radius={0.015} color="#2a2f33"/>)}
  </Group>
}

export function WorkDesk({ position, active, withChair = true }: { position: Vec3; active: boolean; withChair?: boolean }) {
  const screen = useMemo(() => screenTexture(active), [active])
  return <Group position={position}>
    <RBox position={[0, 0.74, 0]} size={[1.9, 0.07, 0.95]} radius={0.03} color="#d9c3a0" roughness={0.6}/>
    <RBox position={[-0.9, 0.37, 0]} size={[0.06, 0.72, 0.85]} radius={0.02} color="#e7e2d8"/>
    <RBox position={[0.9, 0.37, 0]} size={[0.06, 0.72, 0.85]} radius={0.02} color="#e7e2d8"/>
    <RBox position={[0.55, 0.52, 0.02]} size={[0.42, 0.4, 0.8]} radius={0.02} color="#e7e2d8"/>
    {/* Monitor */}
    <RBox position={[0, 1.13, 0.22]} size={[0.86, 0.52, 0.05]} radius={0.02} color="#1c2024" roughness={0.4}/>
    <mesh position={[0, 1.13, 0.194]} rotation={[0, Math.PI, 0]}><planeGeometry args={[0.8, 0.46]}/><meshStandardMaterial map={screen} emissive={active ? '#ffffff' : '#000000'} emissiveMap={screen} emissiveIntensity={active ? 0.9 : 0} roughness={0.3}/></mesh>
    <Cyl position={[0, 0.88, 0.25]} radius={0.03} height={0.22} color="#2a2f33"/>
    <RBox position={[0, 0.785, 0.28]} size={[0.3, 0.02, 0.18]} radius={0.01} color="#2a2f33"/>
    {/* Keyboard, mouse and a mug of kopi */}
    <RBox position={[0, 0.79, -0.18]} size={[0.56, 0.025, 0.18]} radius={0.01} color="#3a4046"/>
    <RBox position={[0.42, 0.79, -0.18]} size={[0.07, 0.03, 0.11]} radius={0.02} color="#3a4046"/>
    <Cyl position={[-0.65, 0.84, -0.1]} radius={0.05} height={0.12} color="#f4efe6"/>
    <Cyl position={[-0.65, 0.901, -0.1]} radius={0.043} height={0.005} color="#3b2415"/>
    {withChair && <OfficeChair position={[0, 0, -0.78]}/>}
  </Group>
}

/** Long meeting table along x (`length` long), with laptops, notebooks and drinks along it. */
export function LongTable({ position, length }: { position: Vec3; length: number }) {
  const places = Math.max(1, Math.floor(length / 0.8))
  return <Group position={position}>
    <RBox position={[0, 0.74, 0]} size={[length, 0.07, 1.1]} radius={0.03} color="#6e4a30" roughness={0.4}/>
    {[-length / 2 + 0.35, length / 2 - 0.35].map((x) => <RBox key={x} position={[x, 0.37, 0]} size={[0.12, 0.72, 0.8]} radius={0.02} color="#2a2f33"/>)}
    <RBox position={[0, 0.08, 0]} size={[length - 0.5, 0.06, 0.12]} radius={0.02} color="#2a2f33"/>
    {Array.from({ length: places }, (_, index) => {
      const x = -length / 2 + 0.4 + index * ((length - 0.8) / Math.max(1, places - 1))
      const side = index % 2 === 0 ? -1 : 1
      return <group key={index}>
        {index % 3 === 0 ? <><RBox position={[x, 0.79, side * 0.3]} size={[0.34, 0.02, 0.24]} radius={0.01} color="#c9ced3" metalness={0.4}/><RBox position={[x, 0.9, side * 0.42]} rotation={[side * 0.35, 0, 0]} size={[0.34, 0.22, 0.015]} radius={0.01} color="#2a2f33"/></>
          : <RBox position={[x, 0.785, side * 0.32]} size={[0.22, 0.015, 0.3]} radius={0.005} color={index % 3 === 1 ? '#f4f1ea' : '#e9c46a'}/>}
        <Cyl position={[x + 0.25, 0.83, side * 0.18]} radius={0.04} height={0.1} color={index % 2 ? '#ffffff' : '#c62828'}/>
      </group>
    })}
  </Group>
}

/** Mobile whiteboard on legs, facing +z, with a sketch, sticky notes and a marker tray. */
export function Whiteboard({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return <Group position={position} rotation={rotation}>
    {[-0.82, 0.82].map((x) => <group key={x}>
      <RBox position={[x, 0.85, 0]} size={[0.05, 1.7, 0.05]} radius={0.01} color="#9aa2a6" metalness={0.5}/>
      <RBox position={[x, 0.04, 0]} size={[0.06, 0.04, 0.5]} radius={0.01} color="#6d7479" metalness={0.5}/>
    </group>)}
    <RBox position={[0, 1.3, 0.03]} size={[1.6, 1.0, 0.04]} radius={0.015} color="#c9ced3" metalness={0.3}/>
    <mesh position={[0, 1.3, 0.052]}><planeGeometry args={[1.5, 0.9]}/><meshStandardMaterial color="#fbfbf8" roughness={0.25}/></mesh>
    {/* A flow sketch: boxes and arrows in marker colours */}
    {[[-0.5, 1.5, '#2f6fb5'], [0, 1.5, '#2f6fb5'], [0.5, 1.5, '#2a9d8f'], [-0.25, 1.15, '#c62828']].map(([x, y, color]) => <RBox key={`${x}${y}`} position={[x as number, y as number, 0.056]} size={[0.3, 0.16, 0.004]} radius={0.004} color={color as string} opacity={0.85} shadow={false}/>)}
    {[[-0.25, 1.5], [0.25, 1.5]].map(([x, y]) => <RBox key={`a${x}`} position={[x, y, 0.056]} size={[0.2, 0.012, 0.004]} radius={0.002} color="#1c1f24" shadow={false}/>)}
    <RBox position={[-0.1, 1.32, 0.056]} rotation={[0, 0, -0.7]} size={[0.3, 0.012, 0.004]} radius={0.002} color="#1c1f24" shadow={false}/>
    {[[0.45, 1.12, '#f4d35e'], [0.6, 1.0, '#f4a3b8'], [0.38, 0.98, '#8fd18a']].map(([x, y, color]) => <RBox key={`n${x}`} position={[x as number, y as number, 0.058]} size={[0.12, 0.12, 0.004]} radius={0.004} color={color as string} shadow={false}/>)}
    <RBox position={[0, 0.82, 0.09]} size={[1.2, 0.03, 0.08]} radius={0.01} color="#9aa2a6" metalness={0.5}/>
    {['#1c1f24', '#c62828', '#2f6fb5'].map((color, index) => <Cyl key={color} position={[-0.2 + index * 0.15, 0.85, 0.1]} rotation={[0, 0, Math.PI / 2]} radius={0.012} height={0.12} color={color}/>)}
  </Group>
}

export function Sofa({ position, rotation = 0, color = '#5b6f8c' }: { position: Vec3; rotation?: number; color?: string }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.28, 0]} size={[2.4, 0.36, 0.9]} radius={0.1} color={color} roughness={0.95}/>
    <RBox position={[0, 0.66, -0.36]} size={[2.4, 0.62, 0.2]} radius={0.1} color={color} roughness={0.95}/>
    <RBox position={[-1.12, 0.52, 0]} size={[0.2, 0.42, 0.9]} radius={0.08} color={color} roughness={0.95}/>
    <RBox position={[1.12, 0.52, 0]} size={[0.2, 0.42, 0.9]} radius={0.08} color={color} roughness={0.95}/>
    {[-0.5, 0.5].map((x) => <RBox key={x} position={[x, 0.5, 0.05]} size={[0.95, 0.14, 0.7]} radius={0.07} color="#6e83a2" roughness={0.95}/>)}
    <RBox position={[-0.7, 0.72, -0.18]} size={[0.38, 0.34, 0.14]} radius={0.07} color="#e0a43a" roughness={0.95}/>
  </Group>
}

export function Armchair({ position, rotation = 0, color }: { position: Vec3; rotation?: number; color: string }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.3, 0]} size={[0.9, 0.4, 0.85]} radius={0.12} color={color} roughness={0.95}/>
    <RBox position={[0, 0.66, -0.34]} size={[0.9, 0.52, 0.18]} radius={0.08} color={color} roughness={0.95}/>
  </Group>
}

export function CoffeeTable({ position }: { position: Vec3 }) {
  return <Group position={position}>
    <RBox position={[0, 0.36, 0]} size={[1.3, 0.07, 0.7]} radius={0.03} color="#8a5a3a" roughness={0.5}/>
    {[[-0.55, -0.27], [0.55, -0.27], [-0.55, 0.27], [0.55, 0.27]].map(([x, z]) => <Cyl key={`${x}${z}`} position={[x, 0.17, z]} radius={0.03} height={0.34} color="#2a2f33"/>)}
    {/* Teh botol and a toples of kerupuk */}
    <Cyl position={[-0.3, 0.48, 0.05]} radius={0.04} height={0.18} color="#3a1f12" opacity={0.85}/>
    <Cyl position={[0.25, 0.49, 0]} radius={0.12} height={0.2} color="#dfe8e6" opacity={0.55} roughness={0.1}/>
    <Cyl position={[0.25, 0.47, 0]} radius={0.1} height={0.14} color="#f1d9a6"/>
  </Group>
}

/** A round café table on a pedestal, with a laptop and coffee: the collaboration corner. */
export function RoundTable({ position }: { position: Vec3 }) {
  return <Group position={position}>
    <Cyl position={[0, 0.74, 0]} radius={0.55} height={0.05} color="#e8dcc6" roughness={0.45} segments={32}/>
    <Cyl position={[0, 0.37, 0]} radius={0.05} height={0.72} color="#2a2f33" metalness={0.4}/>
    <Cyl position={[0, 0.02, 0]} radius={0.3} height={0.04} color="#2a2f33" metalness={0.4}/>
    {/* An open laptop, a notebook and two cups */}
    <RBox position={[-0.1, 0.78, 0.05]} size={[0.34, 0.02, 0.24]} radius={0.01} color="#bfc4c9" metalness={0.4}/>
    <RBox position={[-0.1, 0.9, -0.07]} size={[0.34, 0.22, 0.015]} radius={0.01} rotation={[-0.25, 0, 0]} color="#2a2f33"/>
    <RBox position={[0.25, 0.775, 0.18]} size={[0.16, 0.015, 0.22]} radius={0.005} color="#e0a43a"/>
    <Cyl position={[0.28, 0.81, -0.18]} radius={0.04} height={0.09} color="#f4efe6"/>
    <Cyl position={[-0.34, 0.81, 0.3]} radius={0.04} height={0.09} color="#2f6f8f"/>
  </Group>
}

/** A wooden café stool with a cushion. */
export function CafeStool({ position, color = '#d9784a' }: { position: Vec3; color?: string }) {
  return <Group position={position}>
    <Cyl position={[0, 0.46, 0]} radius={0.2} height={0.06} color={color} roughness={0.9}/>
    <Cyl position={[0, 0.42, 0]} radius={0.21} height={0.03} color="#8a5a3a"/>
    {[[0.13, 0.13], [-0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]].map(([x, z]) => <Cyl key={`${x}${z}`} position={[x, 0.2, z]} radius={0.02} height={0.4} color="#6b4a32"/>)}
  </Group>
}

/** A tall planter box with a row of leafy plants: a soft divider between desk pods. */
export function PlanterBox({ position, length = 1.2, rotation = 0 }: { position: Vec3; length?: number; rotation?: number }) {
  const leaves = Math.max(2, Math.round(length / 0.4))
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.3, 0]} size={[length, 0.6, 0.4]} radius={0.03} color="#e7e2d8" roughness={0.8}/>
    {Array.from({ length: leaves }, (_, index) => {
      const x = -length / 2 + (index + 0.5) * (length / leaves)
      return <mesh key={index} position={[x, 0.8 + (index % 2) * 0.1, 0]} castShadow><icosahedronGeometry args={[0.24, 1]}/><meshStandardMaterial color={index % 2 ? '#4f8a4a' : '#5f9d55'} roughness={0.85} flatShading/></mesh>
    })}
  </Group>
}

export function Plant({ position, size = 1 }: { position: Vec3; size?: number }) {
  return <Group position={position} scale={size}>
    <Cyl position={[0, 0.22, 0]} radius={0.2} top={0.26} height={0.44} color="#b0643a" roughness={0.8}/>
    {[[0, 0.75, 0, 0.32], [0.14, 0.95, 0.05, 0.22], [-0.12, 0.92, -0.06, 0.24], [0, 1.12, 0, 0.18]].map(([x, y, z, r]) => <mesh key={`${x}${y}`} position={[x, y, z]} castShadow><icosahedronGeometry args={[r, 1]}/><meshStandardMaterial color="#4f8a4a" roughness={0.85} flatShading/></mesh>)}
  </Group>
}

export function Bookshelf({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  const books = useMemo(() => Array.from({ length: 18 }, (_, index) => ({ color: ['#b54b45', '#2f6f8f', '#e0a43a', '#4f8a4a', '#6a4d8d', '#dcd6c8'][index % 6], height: 0.26 + ((index * 7) % 5) * 0.03 })), [])
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 1, 0]} size={[1.4, 2, 0.4]} radius={0.02} color="#6b4a32"/>
    {[0.35, 0.95, 1.55].map((y, shelf) => books.slice(shelf * 6, shelf * 6 + 6).map((book, index) => <RBox key={`${shelf}-${index}`} position={[-0.5 + index * 0.2, y + book.height / 2, 0.08]} size={[0.14, book.height, 0.26]} radius={0.01} color={book.color}/>))}
  </Group>
}

export function Television({ position }: { position: Vec3 }) {
  return <Group position={position}>
    <RBox position={[0, 0, 0]} size={[2, 1.15, 0.08]} radius={0.03} color="#111416" roughness={0.3}/>
    <mesh position={[0, 0, 0.045]}><planeGeometry args={[1.88, 1.03]}/><meshStandardMaterial color="#1d5a6b" emissive="#2a8aa0" emissiveIntensity={0.55} roughness={0.2}/></mesh>
  </Group>
}

export function WallClock({ position }: { position: Vec3 }) {
  return <Group position={position}>
    <Cyl position={[0, 0, 0]} radius={0.3} height={0.05} rotation={[Math.PI / 2, 0, 0]} color="#f4efe6" segments={28}/>
    <RBox position={[0, 0.07, 0.035]} size={[0.03, 0.18, 0.01]} radius={0.004} color="#1c2024"/>
    <RBox position={[0.06, 0, 0.035]} size={[0.14, 0.025, 0.01]} radius={0.004} color="#1c2024"/>
  </Group>
}
