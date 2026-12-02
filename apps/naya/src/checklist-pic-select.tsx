import { POOL_LABEL, teamLabel } from './format.ts'
import { AUTO, memberLabel, PRESENCE_RANK, TEAMS, teamPic } from './checklist-pic.ts'
import type { Member, NayaPool } from './types.ts'

/**
 * A team member picker, grouped by pool, the most available first. With `autoPool`, the first
 * option is "auto" (the most available member of that pool); otherwise "" is nobody. With `teams`,
 * a whole team can be picked too.
 */
export function PicSelect({ value, people: list, onChange, label, disabled, autoPool, teams }: { value: string | null; people: Member[]; onChange: (pic: string | null) => void; label: string; disabled?: boolean; autoPool?: NayaPool | null; teams?: boolean }) {
  const groups: [string, Member[]][] = [...(['review', 'design', 'development'] as NayaPool[]).map((pool): [string, Member[]] => [POOL_LABEL[pool], list.filter((member) => member.pool === pool)]), ['Lainnya', list.filter((member) => !member.pool)]]
  const sorted = (members: Member[]) => [...members].sort((a, b) => PRESENCE_RANK[a.presence] - PRESENCE_RANK[b.presence] || a.load - b.load || a.name.localeCompare(b.name))
  return <label className="select-label">{label} <select value={value ?? (autoPool ? AUTO : '')} disabled={disabled} onChange={(event) => onChange(event.target.value && event.target.value !== AUTO ? event.target.value : autoPool ? AUTO : null)}>
    {autoPool ? <option value={AUTO}>Otomatis: {POOL_LABEL[autoPool]} yang tersedia (prioritas santai)</option> : <option value="">— belum ada —</option>}
    {teams && <optgroup label="Satu tim">{TEAMS.map((team) => <option key={team} value={teamPic(team)}>{teamLabel(team)} ({list.filter((member) => member.pool === team).length} orang)</option>)}</optgroup>}
    {groups.filter(([, members]) => members.length).map(([name, members]) => <optgroup key={name} label={name}>{sorted(members).map((member) => <option key={member.id} value={member.id}>{memberLabel(member)}</option>)}</optgroup>)}
  </select></label>
}
