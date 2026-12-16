// Avatar colours (NAYA_REDESIGN_RULES.md §3.7): six token pairs (--ny-avatar-{1..6}-bg/-fg) picked
// deterministically, so a person keeps the same colour on every card and every visit. Teams get a fixed
// tone by role: Designer violet (4), Developer teal (6).

export type AvatarTone = 1 | 2 | 3 | 4 | 5 | 6

export const TEAM_TONE: Record<'design' | 'development', AvatarTone> = { design: 4, development: 6 }

/** A stable tone for a name or id (FNV-1a over its characters, case-insensitive). */
export function avatarTone(key: string): AvatarTone {
  let hash = 0x811c9dc5
  for (const char of key.trim().toLowerCase()) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 0x01000193)
  }
  return (((hash >>> 0) % 6) + 1) as AvatarTone
}
