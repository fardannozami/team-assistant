import { useMemo } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '../../office3d-layout.ts'
import { signTexture } from '../textures.ts'
import { CartLamp } from './indonesian.tsx'
import { Cyl, Group, RBox } from './primitives.tsx'

// ---------------------------------------------------------------------------
// Street: the kopi bicycle, trees and street lamps

/** A thin rod between two points (bicycle frame, handlebar). */
function Rod({ from, to, radius = 0.025, color }: { from: Vec3; to: Vec3; radius?: number; color: string }) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new THREE.Vector3(...from)
    const end = new THREE.Vector3(...to)
    const direction = end.clone().sub(start)
    return { position: start.add(end).multiplyScalar(0.5), quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()), length: direction.length() }
  }, [from, to])
  return <mesh position={position} quaternion={quaternion} castShadow>
    <cylinderGeometry args={[radius, radius, length, 8]}/>
    <meshStandardMaterial color={color} metalness={0.5} roughness={0.35}/>
  </mesh>
}

function BikeWheel({ x }: { x: number }) {
  return <group position={[x, 0.33, 0]}>
    <mesh castShadow><torusGeometry args={[0.3, 0.035, 8, 28]}/><meshStandardMaterial color="#1f2326" roughness={0.8}/></mesh>
    <mesh><torusGeometry args={[0.26, 0.012, 6, 28]}/><meshStandardMaterial color="#c9ced0" metalness={0.7} roughness={0.3}/></mesh>
    {[0, 1, 2, 3].map((spoke) => <mesh key={spoke} rotation={[0, 0, (spoke / 4) * Math.PI]}><boxGeometry args={[0.52, 0.008, 0.008]}/><meshStandardMaterial color="#c9ced0" metalness={0.7}/></mesh>)}
  </group>
}

/** Kopi keliling: a bicycle with a cooler box, thermoses and strings of coffee sachets. */
export function KopiSepeda({ position, rotation = 0, night = false }: { position: Vec3; rotation?: number; night?: boolean }) {
  const sign = useMemo(() => signTexture('KOPI', '#4a2c1d', '#ffe3b3', 'PANAS · ES · SACHET'), [])
  const frame = '#1f6f5c'
  const sachets = ['#6b3b1e', '#d64545', '#e2b33c', '#2c2c2c', '#b0703a', '#e8e1d0']
  return <Group position={position} rotation={rotation}>
    <BikeWheel x={-0.55}/><BikeWheel x={0.55}/>
    <Rod from={[-0.55, 0.33, 0]} to={[-0.15, 0.36, 0]} color={frame}/>
    <Rod from={[-0.15, 0.36, 0]} to={[-0.25, 0.9, 0]} color={frame}/>
    <Rod from={[-0.25, 0.85, 0]} to={[0.42, 0.88, 0]} color={frame}/>
    <Rod from={[-0.15, 0.36, 0]} to={[0.42, 0.88, 0]} color={frame}/>
    <Rod from={[0.55, 0.33, 0]} to={[0.45, 1.05, 0]} color={frame}/>
    <Rod from={[0.45, 1.05, -0.28]} to={[0.45, 1.05, 0.28]} radius={0.02} color="#2a2f33"/>
    <Rod from={[-0.55, 0.33, 0]} to={[-0.25, 0.85, 0]} radius={0.018} color={frame}/>
    <RBox position={[-0.27, 0.95, 0]} size={[0.26, 0.06, 0.14]} radius={0.03} color="#2a2f33"/>
    <Rod from={[-0.15, 0.36, 0]} to={[-0.05, 0, 0.18]} radius={0.015} color="#8b9297"/>
    {/* Rear rack: cooler box with the sign, thermoses on top */}
    <RBox position={[-0.62, 0.78, 0]} size={[0.62, 0.05, 0.42]} radius={0.01} color="#8b9297" metalness={0.5}/>
    <RBox position={[-0.62, 1.03, 0]} size={[0.58, 0.44, 0.44]} radius={0.04} color="#3d7fd6"/>
    <mesh position={[-0.62, 1.03, 0.225]}><planeGeometry args={[0.54, 0.17]}/><meshStandardMaterial map={sign}/></mesh>
    <mesh position={[-0.62, 1.03, -0.225]} rotation={[0, Math.PI, 0]}><planeGeometry args={[0.54, 0.17]}/><meshStandardMaterial map={sign}/></mesh>
    <Cyl position={[-0.76, 1.42, 0.08]} radius={0.08} height={0.34} color="#c62828" roughness={0.4}/>
    <Cyl position={[-0.5, 1.42, 0.08]} radius={0.08} height={0.34} color="#d9dde0" metalness={0.7} roughness={0.25}/>
    <Cyl position={[-0.63, 1.38, -0.1]} radius={0.07} height={0.26} color="#f0f0ec"/>
    {/* Renteng sachets hanging from the handlebar */}
    {sachets.map((color, index) => <RBox key={index} position={[0.5, 0.78, -0.22 + index * 0.09]} size={[0.012, 0.46, 0.07]} radius={0.004} color={color} shadow={false}/>)}
    <CartLamp position={[0.52, 1.18, 0]} night={night}/>
  </Group>
}

export function Tree({ position, size = 1 }: { position: Vec3; size?: number }) {
  return <Group position={position} scale={size}>
    <Cyl position={[0, 0.9, 0]} radius={0.16} top={0.12} height={1.8} color="#6b4a32" roughness={0.9}/>
    {[[0, 2.2, 0, 1], [0.5, 1.9, 0.2, 0.7], [-0.45, 2.0, -0.2, 0.75], [0.1, 2.7, 0.1, 0.7]].map(([x, y, z, r]) => <mesh key={`${x}${y}`} position={[x, y, z]} castShadow><icosahedronGeometry args={[r, 1]}/><meshStandardMaterial color="#3f7a3c" roughness={0.9} flatShading/></mesh>)}
  </Group>
}

export function StreetLamp({ position, night = false }: { position: Vec3; night?: boolean }) {
  return <Group position={position}>
    <Cyl position={[0, 1.6, 0]} radius={0.06} height={3.2} color="#2f3336" metalness={0.5}/>
    <RBox position={[0.35, 3.15, 0]} size={[0.8, 0.06, 0.06]} radius={0.02} color="#2f3336"/>
    <RBox position={[0.7, 3.05, 0]} size={[0.3, 0.12, 0.2]} radius={0.04} color="#f5e6b8" emissive="#ffd98a" emissiveIntensity={night ? 2.5 : 0.2}/>
    {night && <pointLight position={[0.7, 2.9, 0]} color="#ffd08a" intensity={10} distance={8} decay={2}/>}
  </Group>
}
