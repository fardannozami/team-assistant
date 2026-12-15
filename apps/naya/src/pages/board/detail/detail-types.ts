import type { PostResult } from '../../../access.ts'

/**
 * Sends one action for the open card (`POST /api/tasks/:id/<path>`, `board` added to the body). When it
 * succeeds the drawer reads the card again and the board refreshes; the caller only shows its own result.
 */
export type Mutate = <T = { ok: true }>(path: string, body?: Record<string, unknown>) => Promise<PostResult<T>>

/** A sentence about what just happened: good news is announced politely, a failure as an alert. */
export interface Notice { ok: boolean; text: string }
