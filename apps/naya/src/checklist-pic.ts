import { PRESENCE_LABEL } from './format.ts'
import type { Member, NayaPool } from './types.ts'

export const PRESENCE_RANK: Record<Member['presence'], number> = { standby: 0, working: 1, absent: 2, resting: 3 }

/** "auto" in a picker: leave the choice to handover time. */
export const AUTO = 'auto'

/** A whole team as the card's PIC, as the API takes it ("all:design", "all:development"). */
export const TEAMS = ['design', 'development'] as const
export const teamPic = (team: Exclude<NayaPool, 'review'>) => `all:${team}`

export const memberLabel = (member: Member) => `${member.name} · ${PRESENCE_LABEL[member.presence]}${member.load ? ` · ${member.load} antrean` : ''}`

