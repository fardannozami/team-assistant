import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '../../office3d-layout.ts'
import { Cyl, Group, RBox } from './primitives.tsx'

// ---------------------------------------------------------------------------
// Lighting and climate

/** Suspended linear LED fixture, the usual office light: cool white, brighter in the evening. */
export function OfficeLight({ position, rotation = 0, night }: { position: Vec3; rotation?: number; night: boolean }) {
  return <Group position={position} rotation={rotation}>
    {[-0.55, 0.55].map((x) => <Cyl key={x} position={[x, 0.3, 0]} radius={0.006} height={0.6} color="#8b9297"/>)}
    <RBox position={[0, 0, 0]} size={[1.4, 0.06, 0.16]} radius={0.02} color="#d9dde0" metalness={0.4} roughness={0.35} shadow={false}/>
    <mesh position={[0, -0.032, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <planeGeometry args={[1.32, 0.11]}/>
      <meshStandardMaterial color="#ffffff" emissive="#f2f6ff" emissiveIntensity={night ? 2.6 : 0.9} side={THREE.DoubleSide}/>
    </mesh>
    {night && <pointLight position={[0, -0.3, 0]} color="#f1f5ff" intensity={8} distance={7} decay={2}/>}
  </Group>
}

/** Wall-mounted split AC with a gently swinging louvre. */
export function AirConditioner({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  const louvre = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => { if (louvre.current) louvre.current.rotation.x = 0.5 + Math.sin(clock.elapsedTime * 0.6) * 0.25 })
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0, 0.13]} size={[1.05, 0.32, 0.24]} radius={0.06} color="#f6f7f5" roughness={0.35}/>
    <RBox position={[0, -0.03, 0.255]} size={[0.95, 0.02, 0.01]} radius={0.004} color="#dfe3e4" shadow={false}/>
    <mesh ref={louvre} position={[0, -0.14, 0.24]}><boxGeometry args={[0.9, 0.012, 0.08]}/><meshStandardMaterial color="#e3e6e6"/></mesh>
    <mesh position={[0.4, 0.07, 0.256]}><circleGeometry args={[0.012, 10]}/><meshStandardMaterial color="#6cf08a" emissive="#4be07a" emissiveIntensity={1.2}/></mesh>
    <Cyl position={[-0.46, -0.3, 0.06]} radius={0.02} height={0.35} color="#e6e8e6"/>
  </Group>
}

/** The AC's outdoor unit, with a slowly spinning fan. */
export function AcOutdoorUnit({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  const fan = useRef<THREE.Group>(null)
  useFrame((_, delta) => { if (fan.current) fan.current.rotation.z -= delta * 6 })
  return <Group position={position} rotation={rotation}>
    <RBox position={[0, 0.34, 0]} size={[0.85, 0.6, 0.32]} radius={0.03} color="#e9ebe8" roughness={0.45}/>
    <mesh position={[-0.12, 0.34, 0.165]}><circleGeometry args={[0.22, 24]}/><meshStandardMaterial color="#3a4046"/></mesh>
    <group ref={fan} position={[-0.12, 0.34, 0.17]}>{[0, 1, 2].map((blade) => <mesh key={blade} rotation={[0, 0, (blade / 3) * Math.PI * 2]}><boxGeometry args={[0.04, 0.36, 0.005]}/><meshStandardMaterial color="#9aa2a6"/></mesh>)}</group>
    <RBox position={[0, 0.02, 0]} size={[0.9, 0.04, 0.36]} radius={0.01} color="#8b9297"/>
  </Group>
}
