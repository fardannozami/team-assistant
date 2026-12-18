import { Lock } from 'lucide-react'
import type { OfficeRoom, OfficeStation } from '../../types.ts'
import { TAG_ICON } from './office-chrome.ts'
import { officeStateLabel, roomLabel, ROOMS } from './office-prefs.ts'
import { PixelCharacter } from './PixelCharacter.tsx'
import { StationBadge } from './StationBadge.tsx'

type Select = (station: OfficeStation, trigger: HTMLElement | null) => void

function StationButton2d({ station, onSelect }: { station: OfficeStation; onSelect: Select }) {
  const busy = ['Working', 'Reviewing', 'Collaborating'].includes(station.state)
  // Labels in the redesign's look (ny-office.css "Labels in the scene"), stacked over the pixel character.
  return <button className={`pixel-station ${station.roomPosition} state-${station.state.toLowerCase()}`} onClick={(event) => onSelect(station, event.currentTarget)} aria-label={`${station.name}. ${officeStateLabel(station)}${station.activity ? `: ${station.activity}` : ''}. Buka detail.`} title={station.activity || officeStateLabel(station)}>{busy && station.activity && <span className="ny-office-bubble" aria-hidden="true">{station.activity}</span>}<span className="ny-office-tag">{station.privacy === 'locked' && <Lock {...TAG_ICON}/>}<span className="ny-office-tag-name">{station.name}</span></span><StationBadge station={station}/>{station.state === 'Unknown' && <span className="ny-office-tag-note">Status belum jelas</span>}<PixelCharacter agent={station.id}/></button>
}

/** The 2D pixel office: room tabs (ny-office.css, like the floor tabs of 3D), then the chosen room's hot desks, meeting table or lounge. */
export function OfficeRoom2d({ room, counts, stations, deskCount, hasOffice, onChooseRoom, onSelect }: { room: OfficeRoom; counts: Record<OfficeRoom, number>; stations: OfficeStation[]; deskCount: number; hasOffice: boolean; onChooseRoom: (room: OfficeRoom) => void; onSelect: Select }) {
  const button = (station: OfficeStation) => <StationButton2d key={station.id} station={station} onSelect={onSelect}/>
  return <><div className="ny-office-rooms ny-office-segment" role="tablist" aria-label="Ruangan kantor">{ROOMS.map((item) => <button type="button" role="tab" aria-selected={room === item} onClick={() => onChooseRoom(item)} key={item}><span>{roomLabel(item)}</span> <span className="ny-office-count">{counts[item]}</span></button>)}</div>
    <div className="room-scroll"><section className={`pixel-room flow ${room.toLowerCase()}`} aria-label={roomLabel(room)}><div className="room-label"><span>{roomLabel(room)}</span><small>{room === 'Workspace' ? `${deskCount} hot desk + ruang rapat` : 'Area istirahat'}</small></div>
      {room === 'Workspace' ? <>
        <div className="flow-desks">{Array.from({ length: deskCount }, (_, index) => {
          const atDesk = stations.find((station) => station.seat === index + 1 && station.roomPosition !== 'meeting-area')
          return <div className="flow-desk-cell" key={index}>{atDesk && button(atDesk)}<div className={`ws-desk${atDesk && atDesk.state !== 'Offline' ? ' occupied' : ''}`} aria-hidden="true"><i/></div></div>
        })}</div>
        <div className="flow-meeting"><div className="meeting-table" aria-hidden="true"><span>RAPAT</span></div><div className="flow-crew">{stations.filter((station) => station.roomPosition === 'meeting-area').map(button)}</div></div>
      </> : <>
        <div className="flow-lounge-props" aria-hidden="true"><div className="pixel-tv"/><div className="lounge-chair"/><div className="lounge-sofa"/><div className="coffee-table"/><div className="lounge-chair"/><div className="pixel-plant"/></div>
        <div className="flow-crew">{stations.map(button)}</div>
      </>}
      {room === 'Lounge' && stations.length === 0 && <p className="room-empty">Tidak ada agent yang sedang santai</p>}
      {room === 'Workspace' && stations.length === 0 && hasOffice && <p className="room-empty">Meja kosong · kru sedang di lounge</p>}
    </section></div></>
}
