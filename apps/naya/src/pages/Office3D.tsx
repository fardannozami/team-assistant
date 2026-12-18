import { Canvas } from '@react-three/fiber'
import { IdCard, Lock, Moon, Move, RotateCcw } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type * as THREE from 'three'
import { createLayout, FLOOR_HEIGHT, floorOf, idlePlan, placementFor, type Floor } from '../office3d-layout.ts'
import { Environment } from '../scene3d/environment.tsx'
import { WorkDesk } from '../scene3d/props.tsx'
import { CONTROL_ICON } from '../components/ny-ui/index.ts'
import { isResting, stationBadge } from '../team.ts'
import type { OfficeStation } from '../types.ts'
import { TAG_ICON } from './office/office-chrome.ts'
import { StationBadge } from './office/StationBadge.tsx'
import { Character } from './office3d/Character.tsx'
import { Controls, type ViewHandle } from './office3d/Controls.tsx'
import { useClock, useFloor, useStoredFlag, useThemeName } from './office3d/hooks.ts'
import { LabelProjector } from './office3d/LabelProjector.tsx'
import { Lighting } from './office3d/Lighting.tsx'
import { register } from './office3d/registry.ts'

export type { ViewHandle } from './office3d/Controls.tsx'

// 3D view of the same Office snapshot the 2D view renders. Positions come from each station's
// room, roomPosition and seat, so the 3D office shows exactly the states the server derived.

const FLOORS: { floor: Floor; label: string; title: string }[] = [
  { floor: 2, label: 'Kamar & Balkon', title: 'Lantai 2: kamar tidur, lesehan, dan balkon' },
  { floor: 1, label: 'Kantor', title: 'Lantai 1: kantor, lounge, pantry, dan ruang game' },
]
/** More people than this and the speech bubbles only show on hover or focus. */
const CROWDED = 8
const SLEEP_KEY = 'mc.officeSleep'

export default function Office3D({ stations, onSelect }: { stations: OfficeStation[]; onSelect: (station: OfficeStation, trigger: HTMLElement | null) => void }) {
  const anchors = useRef(new Map<string, THREE.Object3D>())
  const labels = useRef(new Map<string, HTMLElement>())
  const view = useRef<ViewHandle>(null)
  const floorTabs = useRef<HTMLDivElement>(null)
  const [panMode, setPanMode] = useState(false)
  const [keyTarget, setKeyTarget] = useState<HTMLElement | null>(null)
  const theme = useThemeName()
  const [floor, setFloor] = useFloor()
  const [sleepMode, setSleepMode] = useStoredFlag(SLEEP_KEY)
  const now = useClock(2000)
  // One unlabeled desk per agent (hot desking); the building is sized for the crew.
  const layout = useMemo(() => createLayout(stations.length), [stations.length])
  // Idle agents wander between the lounge, the game room, the pantry, the street food and
  // lantai 2 (decorative only), spread so no two share a spot. With sleep mode on, every idle
  // agent goes to bed upstairs instead. People who have checked out always rest there.
  const idleSeats = stations.filter((station) => station.state === 'Idle' && station.room === 'Lounge').map((station) => station.seat)
  const plan = idlePlan(idleSeats, now, layout, sleepMode ? idleSeats : stations.filter(isResting).map((station) => station.seat))
  const wandering = (station: OfficeStation) => station.state === 'Idle' && station.room === 'Lounge' ? plan.get(station.seat) : undefined
  // Agents at the meeting table take the next free place around it.
  const meetingOrder = stations.filter((station) => station.roomPosition === 'meeting-area').map((station) => station.id)
  const placement = (station: OfficeStation) => wandering(station)?.placement ?? placementFor(station, layout, Math.max(0, meetingOrder.indexOf(station.id)))
  const floorCount = (value: Floor) => stations.filter((station) => floorOf(placement(station).position) === value).length
  const occupiedSeats = new Set(stations.filter((station) => station.room === 'Workspace' && station.roomPosition !== 'meeting-area' && station.state !== 'Offline').map((station) => station.seat))
  // With a big crew the speech bubbles would cover each other: they show on hover or focus.
  const crowded = stations.length > CROWDED
  return <div className={`office-3d${crowded ? ' crowded' : ''}`} ref={setKeyTarget} tabIndex={0} role="region" aria-label="Kantor 3D. Seret untuk memutar, seret klik kanan atau dua jari untuk menggeser, scroll untuk zoom, tombol panah untuk menggeser saat fokus. Page Up dan Page Down untuk pindah lantai." onKeyDown={(event) => {
    if (event.key === 'PageUp' || event.key === 'PageDown') { event.preventDefault(); setFloor(event.key === 'PageUp' ? 2 : 1) }
  }}>
    <Canvas shadows dpr={[1, 2]} camera={{ position: [-3, 13, 16], fov: 40, near: 0.5, far: 150 }} gl={{ antialias: true }}>
      <Lighting theme={theme}/>
      <Environment night={theme === 'dark'} layout={layout} floor={floor}/>
      {floor === 1 && layout.desks.map((position, index) => <WorkDesk key={index} position={position} active={occupiedSeats.has(index + 1)} withChair/>)}
      {stations.map((station) => <Character key={station.id} station={station} placement={placement(station)} layout={layout} floor={floor} onSelect={onSelect} anchor={register(anchors, `agent-${station.id}`)}/>)}
      <LabelProjector anchors={anchors} labels={labels} below={floorTabs}/>
      <Controls key={layout.deskCount} ref={view} panMode={panMode} keyTarget={keyTarget} layout={layout} elevation={floor === 2 ? FLOOR_HEIGHT : 0}/>
    </Canvas>
    <div className="office-3d-labels">
      {stations.map((station) => {
        const badge = stationBadge(station)
        const busy = ['Working', 'Reviewing', 'Collaborating'].includes(station.state)
        const idle = wandering(station)
        const idleLabel = idle && (isResting(station) ? (station.employee?.offShift ? 'Tidur · shift malam belum mulai' : 'Istirahat · sudah checkout') : idle.placement.label ?? idle.stop.label)
        // In the redesign's look (ny-office.css "Labels in the scene"): one name tag with the crew state badge of
        // the side panel, and the activity as a card bubble above it (.speech-3d keeps the crowded hover rule).
        const asleep = idle?.placement.pose === 'lie'
        return <button key={station.id} ref={register(labels, `agent-${station.id}`)} type="button" className={`agent-tag-3d state-${station.state.toLowerCase()}${station.employee ? ' employee' : ''}`} onClick={(event) => onSelect(station, event.currentTarget)} aria-label={`${station.name}. ${badge.label}.${station.activity ? ` ${station.activity}.` : ''}${idleLabel ? ` ${idleLabel}.` : ''} Buka detail.`}>
          {busy && station.activity && <span className="speech-3d ny-office-bubble">{station.activity}</span>}
          {idle && <span className="speech-3d ny-office-bubble" data-kind={asleep ? 'sleep' : 'idle'}>{asleep && <Moon {...TAG_ICON}/>}{idleLabel}</span>}
          <span className="ny-office-tag">{station.privacy === 'locked' && <Lock {...TAG_ICON}/>}{station.employee && <IdCard {...TAG_ICON}/>}<span className="ny-office-tag-name">{station.name}</span><StationBadge station={station}/></span>
        </button>
      })}
    </div>
    {/* Chrome over the scene (ny-office.css): floor tabs under the top bar, camera tools bottom right. */}
    <div ref={floorTabs} className="ny-office-floors ny-office-segment" role="group" aria-label="Lantai">
      {FLOORS.map((item) => <button key={item.floor} type="button" aria-pressed={floor === item.floor} onClick={() => setFloor(item.floor)} title={`${item.title} (Page ${item.floor === 2 ? 'Up' : 'Down'})`}>
        <b className="ny-office-floor-no">{item.floor}</b> <span>{item.label}</span> <small className="ny-office-count">{floorCount(item.floor)}</small>
      </button>)}
    </div>
    <div className="ny-office-cam">
      <button type="button" aria-pressed={sleepMode} onClick={() => { setSleepMode(!sleepMode); if (!sleepMode && idleSeats.length > 0) setFloor(2) }} title="Suruh semua agent yang santai tidur di lantai 2"><Moon {...CONTROL_ICON}/>Tidur</button>
      <button type="button" aria-pressed={panMode} onClick={() => setPanMode((value) => !value)} title="Seret untuk menggeser tampilan, bukan memutarnya"><Move {...CONTROL_ICON}/>Geser</button>
      <button type="button" onClick={() => view.current?.reset()} title="Kembali ke tampilan awal"><RotateCcw {...CONTROL_ICON}/>Atur ulang</button>
    </div>
  </div>
}
