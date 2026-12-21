import { Badge } from '../../components/ny-ui/index.ts'
import { stationBadge } from '../../team.ts'
import type { OfficeStation } from '../../types.ts'
import { HUE_TONE, stationHue } from './office-chrome.ts'

/**
 * A crew member's state as a ny-ui Badge, one hue per state (office-chrome.ts stationHue): Bekerja green,
 * Berdiskusi blue, Mereview violet, Santai / Standby amber, Offline and off-duty grey, unclear dashed.
 * Violet and dashed are drawn in ny-office.css (`.ny-office-state[data-hue]`); the label is team.ts's.
 */
export function StationBadge({ station }: { station: OfficeStation }) {
  const hue = stationHue(station)
  return <Badge tone={HUE_TONE[hue]} className="ny-office-state" data-hue={hue}>{stationBadge(station).label}</Badge>
}
