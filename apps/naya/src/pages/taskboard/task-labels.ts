import { PILLS, type Pill } from '../../pipeline.ts'

export const UNASSIGNED = '(belum ditugaskan)'

/** Hermes statuses in the words of the Digdaya blueprint. */
const STATUS_LABEL: Record<string, string> = {
  triage: 'Triase', todo: 'Antri', scheduled: 'Terjadwal', ready: 'Siap', running: 'Dikerjakan',
  blocked: 'Ditolak / tertahan', review: 'Menunggu review', done: 'Selesai', archived: 'Diarsipkan',
}
export const statusLabel = (status: string) => STATUS_LABEL[status] ?? status

export const FILTERS: { id: string; label: string; statuses?: string[] }[] = [
  { id: 'all', label: 'Semua' },
  ...(Object.keys(PILLS) as Pill[]).map((pill) => ({ id: pill, label: PILLS[pill].label, statuses: PILLS[pill].statuses })),
]

/** Why a blocked task is blocked: a person rejected it, or a worker error / missing input holds it. */
export type BlockedBy = 'rejected' | 'held'

/** From the task's comments: Naya's rejections are recorded as "BLOCKED: [Ditolak oleh …]". */
export function blockedBy(comments: { body: string }[]): BlockedBy {
  const last = [...comments].reverse().find((comment) => comment.body.startsWith('BLOCKED:'))
  return last?.body.includes('[Ditolak oleh') ? 'rejected' : 'held'
}

/** Hermes notes rejections as "BLOCKED: [Ditolak oleh …] reason"; people only need the words. */
export const commentText = (body: string) => body.replace(/^BLOCKED:\s*/, '')

export interface Attachment { id: number; filename: string; size: number; contentType?: string; uploadedBy?: string; createdAt?: string }

export const isText = (file: Attachment) => /^(text\/|application\/json)/.test(file.contentType ?? '')
export const fileSize = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
