import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '../../office3d-layout.ts'
import { merahPutih, signTexture } from '../textures.ts'
import { Cyl, Group, RBox } from './primitives.tsx'

// ---------------------------------------------------------------------------
// Indonesian touches

/** Water dispenser with an upside-down blue galon. */
export function GalonDispenser({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.5, 0]} size={[0.42, 1, 0.42]} radius={0.05} color="#eef0ee" roughness={0.4}/>
    <RBox position={[0, 0.72, 0.19]} size={[0.3, 0.14, 0.06]} radius={0.02} color="#c9ced0"/>
    <Cyl position={[-0.07, 0.72, 0.23]} radius={0.022} height={0.06} rotation={[Math.PI / 2, 0, 0]} color="#d64545"/>
    <Cyl position={[0.07, 0.72, 0.23]} radius={0.022} height={0.06} rotation={[Math.PI / 2, 0, 0]} color="#3d7fd6"/>
    <RBox position={[0, 0.54, 0.16]} size={[0.28, 0.02, 0.14]} radius={0.01} color="#9aa2a6"/>
    {/* The galon: translucent blue, neck down */}
    <Cyl position={[0, 1.33, 0]} radius={0.19} height={0.52} color="#5fb4f2" opacity={0.55} roughness={0.08} segments={24}/>
    <Cyl position={[0, 1.05, 0]} radius={0.06} top={0.17} height={0.1} color="#5fb4f2" opacity={0.6} roughness={0.08}/>
    <Cyl position={[0, 1.6, 0]} radius={0.17} height={0.03} color="#3d8fd6" opacity={0.7}/>
    <Cyl position={[0, 1.3, 0]} radius={0.175} height={0.4} color="#8fd0ff" opacity={0.35} roughness={0.05}/>
  </Group>
}

export function Fridge({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.9, 0]} size={[0.75, 1.8, 0.7]} radius={0.05} color="#dfe3e4" roughness={0.35} metalness={0.2}/>
    <RBox position={[0, 1.3, 0.36]} size={[0.7, 0.02, 0.02]} radius={0.005} color="#9aa2a6"/>
    <RBox position={[0.28, 1.0, 0.37]} size={[0.03, 0.4, 0.03]} radius={0.01} color="#9aa2a6"/>
  </Group>
}

export function PantryCounter({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.45, 0]} size={[2, 0.9, 0.6]} radius={0.02} color="#f2eee6"/>
    <RBox position={[0, 0.92, 0]} size={[2.05, 0.05, 0.65]} radius={0.01} color="#3a3f44" roughness={0.3}/>
    {/* Rice cooker, kopi sachets jar and a kettle */}
    <Cyl position={[-0.6, 1.07, 0]} radius={0.16} height={0.24} color="#f5f5f2"/>
    <Cyl position={[-0.6, 1.2, 0]} radius={0.14} top={0.1} height={0.05} color="#d64545"/>
    <Cyl position={[0.1, 1.05, 0]} radius={0.1} height={0.2} color="#dfe8e6" opacity={0.5}/>
    <Cyl position={[0.1, 1.02, 0]} radius={0.085} height={0.12} color="#6b3b1e"/>
    <Cyl position={[0.62, 1.06, 0]} radius={0.12} top={0.08} height={0.22} color="#b9c0c4" metalness={0.7} roughness={0.25}/>
  </Group>
}

/** Merah Putih on a pole; the cloth waves gently. */
export function FlagPole({ position }: { position: Vec3 }) {
  const cloth = useRef<THREE.Mesh>(null)
  const texture = useMemo(() => merahPutih(), [])
  const geometry = useMemo(() => new THREE.PlaneGeometry(1.2, 0.8, 12, 1).translate(0.6, 0, 0), [])
  const base = useMemo(() => Float32Array.from(geometry.attributes.position.array as Float32Array), [geometry])
  useFrame(({ clock }) => {
    const position = geometry.attributes.position
    for (let index = 0; index < position.count; index += 1) {
      const x = base[index * 3]
      position.setZ(index, Math.sin(clock.elapsedTime * 3 + x * 4) * 0.08 * x)
    }
    position.needsUpdate = true
    geometry.computeVertexNormals()
  })
  return <Group position={position}>
    <Cyl position={[0, 0.1, 0]} radius={0.35} height={0.2} color="#bdb6a8"/>
    <Cyl position={[0, 2.6, 0]} radius={0.04} height={5} color="#d9dde0" metalness={0.6} roughness={0.3}/>
    <mesh position={[0, 5.05, 0]}><sphereGeometry args={[0.07, 12, 8]}/><meshStandardMaterial color="#d8b24a" metalness={0.7} roughness={0.3}/></mesh>
    <mesh ref={cloth} position={[0.04, 4.55, 0]} geometry={geometry} castShadow><meshStandardMaterial map={texture} side={THREE.DoubleSide} roughness={0.8}/></mesh>
  </Group>
}

export function PlasticStool({ position, color }: { position: Vec3; color: string }) {
  return <Group position={position}>
    <Cyl position={[0, 0.42, 0]} radius={0.17} height={0.04} color={color} roughness={0.5}/>
    <Cyl position={[0, 0.21, 0]} radius={0.19} top={0.15} height={0.4} color={color} roughness={0.5} segments={8}/>
  </Group>
}

function Wheel({ position }: { position: Vec3 }) {
  return <group position={position}>
    <Cyl position={[0, 0, 0]} radius={0.3} height={0.06} rotation={[0, 0, Math.PI / 2]} color="#1f2326" segments={20}/>
    <Cyl position={[0, 0, 0]} radius={0.08} height={0.08} rotation={[0, 0, Math.PI / 2]} color="#c9ced0" metalness={0.6}/>
  </group>
}

/** A standing street vendor (not an agent: vendors never move and carry no state). */
export function Vendor({ position, rotation = 0, shirt, pants = '#34393f', hat }: { position: Vec3; rotation?: number; shirt: string; pants?: string; hat: 'peci' | 'cap' }) {
  return <Group position={position} rotation={rotation}>
    <RBox position={[-0.11, 0.35, 0]} size={[0.17, 0.66, 0.2]} radius={0.05} color={pants}/>
    <RBox position={[0.11, 0.35, 0]} size={[0.17, 0.66, 0.2]} radius={0.05} color={pants}/>
    <RBox position={[0, 0.98, 0]} size={[0.48, 0.6, 0.3]} radius={0.07} color={shirt} roughness={0.85}/>
    <RBox position={[-0.31, 0.95, 0.05]} size={[0.12, 0.52, 0.14]} radius={0.04} rotation={[-0.35, 0, 0]} color={shirt}/>
    <RBox position={[0.31, 0.95, 0.05]} size={[0.12, 0.52, 0.14]} radius={0.04} rotation={[-0.35, 0, 0]} color={shirt}/>
    <RBox position={[0, 1.5, 0]} size={[0.4, 0.4, 0.37]} radius={0.08} color="#c98e5a" roughness={0.7}/>
    <RBox position={[-0.09, 1.52, 0.186]} size={[0.06, 0.07, 0.01]} radius={0.004} color="#17201e" shadow={false}/>
    <RBox position={[0.09, 1.52, 0.186]} size={[0.06, 0.07, 0.01]} radius={0.004} color="#17201e" shadow={false}/>
    {hat === 'peci'
      ? <RBox position={[0, 1.76, 0]} size={[0.36, 0.14, 0.34]} radius={0.03} color="#1b1d20" roughness={0.9}/>
      : <><RBox position={[0, 1.74, 0]} size={[0.42, 0.12, 0.4]} radius={0.06} color="#c0392b"/><RBox position={[0, 1.7, 0.24]} size={[0.36, 0.03, 0.16]} radius={0.01} color="#c0392b"/></>}
  </Group>
}

/** A small hanging lamp that lights up in the evening. */
export function CartLamp({ position, night }: { position: Vec3; night: boolean }) {
  return <group position={position}>
    <mesh><sphereGeometry args={[0.08, 12, 8]}/><meshStandardMaterial color="#fff2c4" emissive="#ffcc66" emissiveIntensity={night ? 2.2 : 0.1}/></mesh>
    {night && <pointLight color="#ffc978" intensity={4} distance={4.5} decay={2}/>}
  </group>
}

/** Gerobak bakso: pushcart with a glass case, a steaming dandang and plastic stools. */
export function Gerobak({ position, rotation = 0, night = false }: { position: Vec3; rotation?: number; night?: boolean }) {
  const sign = useMemo(() => signTexture('BAKSO', '#c62828', '#fff4d6', 'MALANG · MANTAP'), [])
  const steam = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!steam.current) return
    steam.current.children.forEach((puff, index) => {
      const t = (clock.elapsedTime * 0.5 + index / 3) % 1
      puff.position.y = 1.35 + t * 0.9
      puff.scale.setScalar(0.6 + t)
      ;((puff as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = 0.45 * (1 - t)
    })
  })
  return <Group position={position} rotation={rotation}>
    {/* Cart body on two wheels, with push handles */}
    <RBox position={[0, 0.72, 0]} size={[1.8, 0.8, 0.8]} radius={0.05} color="#f3efe4" roughness={0.6}/>
    <RBox position={[0, 0.34, 0]} size={[1.85, 0.06, 0.85]} radius={0.02} color="#c62828"/>
    <RBox position={[0, 1.14, 0]} size={[1.85, 0.05, 0.85]} radius={0.02} color="#c62828"/>
    <Wheel position={[-0.5, 0.3, 0.45]}/><Wheel position={[-0.5, 0.3, -0.45]}/>
    <Cyl position={[0.75, 0.15, 0]} radius={0.04} height={0.3} color="#2a2f33"/>
    <RBox position={[-1.15, 0.95, 0]} size={[0.5, 0.05, 0.05]} rotation={[0, 0, -0.35]} radius={0.02} color="#6b4a32"/>
    {/* Glass display case with the bakso */}
    <RBox position={[0.35, 1.45, 0]} size={[0.9, 0.55, 0.62]} radius={0.02} color="#d8f0f4" opacity={0.35} roughness={0.05}/>
    {[0, 1, 2, 3, 4, 5].map((index) => <mesh key={index} position={[0.1 + (index % 3) * 0.22, 1.28, -0.12 + Math.floor(index / 3) * 0.22]}><sphereGeometry args={[0.07, 10, 8]}/><meshStandardMaterial color="#a98367" roughness={0.9}/></mesh>)}
    {/* Steaming pot (dandang) */}
    <Cyl position={[-0.45, 1.36, 0]} radius={0.25} height={0.4} color="#b9c0c4" metalness={0.75} roughness={0.25}/>
    <Cyl position={[-0.45, 1.58, 0]} radius={0.26} height={0.04} color="#9aa2a6" metalness={0.75} roughness={0.25}/>
    <group ref={steam} position={[-0.45, 0, 0]}>
      {[0, 1, 2].map((index) => <mesh key={index}><sphereGeometry args={[0.1, 10, 8]}/><meshStandardMaterial color="#ffffff" transparent opacity={0.4} depthWrite={false}/></mesh>)}
    </group>
    {/* Roof with the painted sign and a lamp for the evening */}
    {[[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]].map(([x, z]) => <Cyl key={`${x}${z}`} position={[x, 1.75, z]} radius={0.025} height={1.2} color="#6b4a32"/>)}
    <RBox position={[0, 2.38, 0]} size={[2.1, 0.08, 1.1]} radius={0.03} color="#c62828"/>
    <mesh position={[0, 2.12, 0.42]}><planeGeometry args={[1.7, 0.53]}/><meshStandardMaterial map={sign} roughness={0.7}/></mesh>
    <mesh position={[0, 2.12, -0.42]} rotation={[0, Math.PI, 0]}><planeGeometry args={[1.7, 0.53]}/><meshStandardMaterial map={sign} roughness={0.7}/></mesh>
    <CartLamp position={[0.2, 1.8, 0]} night={night}/>
    <PlasticStool position={[0.5, 0, 1.1]} color="#d64545"/>
    <PlasticStool position={[-0.3, 0, 1.2]} color="#3d7fd6"/>
  </Group>
}
