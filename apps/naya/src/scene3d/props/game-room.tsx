import { useMemo } from 'react'
import type { Vec3 } from '../../office3d-layout.ts'
import { arcadeScreen } from '../textures.ts'
import { PlasticStool } from './indonesian.tsx'
import { Cyl, Group, RBox } from './primitives.tsx'

// ---------------------------------------------------------------------------
// Game room

/** Ping-pong table (along x) with its net. */
export function PingPongTable({ position }: { position: Vec3 }) {
  return <Group position={position}>
    <RBox position={[0, 0.74, 0]} size={[2.74, 0.05, 1.52]} radius={0.02} color="#1f5f8b" roughness={0.45}/>
    <RBox position={[0, 0.768, 0]} size={[2.7, 0.004, 0.03]} radius={0.001} color="#ffffff" shadow={false}/>
    <RBox position={[0, 0.768, 0]} size={[0.02, 0.004, 1.48]} radius={0.001} color="#ffffff" shadow={false}/>
    <RBox position={[0, 0.85, 0]} size={[0.02, 0.16, 1.62]} radius={0.004} color="#f4f4f0" opacity={0.75}/>
    {[[-1.1, -0.6], [1.1, -0.6], [-1.1, 0.6], [1.1, 0.6]].map(([x, z]) => <Cyl key={`${x}${z}`} position={[x, 0.36, z]} radius={0.035} height={0.72} color="#2a2f33"/>)}
    <mesh position={[0.4, 0.8, 0.3]}><sphereGeometry args={[0.03, 10, 8]}/><meshStandardMaterial color="#ff8a1f"/></mesh>
    <RBox position={[-0.9, 0.78, -0.35]} size={[0.16, 0.02, 0.15]} radius={0.01} rotation={[0, 0.4, 0]} color="#c62828"/>
  </Group>
}

/** Upright arcade cabinet with a glowing screen. */
export function ArcadeCabinet({ position, color }: { position: Vec3; color: string }) {
  const screen = useMemo(() => arcadeScreen(), [])
  return <Group position={position}>
    <RBox position={[0, 0.85, 0]} size={[0.72, 1.7, 0.62]} radius={0.04} color={color} roughness={0.5}/>
    <RBox position={[0, 0.95, 0.32]} size={[0.66, 0.06, 0.22]} radius={0.02} color="#1c1f24"/>
    {[-0.15, 0.05, 0.2].map((x, index) => <mesh key={x} position={[x, 0.99, 0.35]}><sphereGeometry args={[0.03, 8, 6]}/><meshStandardMaterial color={['#e63946', '#f4d35e', '#3a86ff'][index]} emissive={['#e63946', '#f4d35e', '#3a86ff'][index]} emissiveIntensity={0.5}/></mesh>)}
    <mesh position={[0, 1.35, 0.315]}><planeGeometry args={[0.56, 0.44]}/><meshStandardMaterial map={screen} emissiveMap={screen} emissive="#ffffff" emissiveIntensity={0.9}/></mesh>
    <RBox position={[0, 1.66, 0.3]} size={[0.66, 0.14, 0.04]} radius={0.01} color="#f4d35e" emissive="#f4d35e" emissiveIntensity={0.6}/>
  </Group>
}

export function Beanbag({ position, color }: { position: Vec3; color: string }) {
  return <group position={position}>
    <mesh position={[0, 0.24, 0]} scale={[1, 0.62, 1]} castShadow receiveShadow><sphereGeometry args={[0.42, 18, 14]}/><meshStandardMaterial color={color} roughness={0.95}/></mesh>
    <mesh position={[0, 0.36, -0.18]} scale={[1, 0.9, 0.55]} castShadow><sphereGeometry args={[0.36, 16, 12]}/><meshStandardMaterial color={color} roughness={0.95}/></mesh>
  </group>
}

/** Karambol (carrom) board on a low stand, with two plastic stools. */
export function CarromTable({ position }: { position: Vec3 }) {
  return <Group position={position}>
    <RBox position={[0, 0.3, 0]} size={[0.5, 0.6, 0.5]} radius={0.03} color="#6b4a32"/>
    <RBox position={[0, 0.63, 0]} size={[0.9, 0.06, 0.9]} radius={0.02} color="#5a3a24"/>
    <RBox position={[0, 0.664, 0]} size={[0.78, 0.01, 0.78]} radius={0.004} color="#e8cf9c" shadow={false}/>
    {[[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]].map(([x, z]) => <mesh key={`${x}${z}`} position={[x, 0.671, z]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.035, 12]}/><meshStandardMaterial color="#1c1f24"/></mesh>)}
    {[[0, 0, '#f4f1ea'], [0.08, 0.05, '#1c1f24'], [-0.07, 0.06, '#f4f1ea'], [0.02, -0.09, '#1c1f24'], [-0.05, -0.05, '#c62828']].map(([x, z, color]) => <Cyl key={`${x}${z}`} position={[x as number, 0.676, z as number]} radius={0.022} height={0.01} color={color as string}/>)}
    <PlasticStool position={[0, 0, 0.75]} color="#3d7fd6"/>
    <PlasticStool position={[0, 0, -0.75]} color="#d64545"/>
  </Group>
}
