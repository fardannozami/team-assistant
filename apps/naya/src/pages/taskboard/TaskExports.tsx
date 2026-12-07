import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.ts'
import { formatDateTime } from '../../format.ts'
import type { Task } from '../../types.ts'

// The agent's latest result as a file, made by the API from its text: Word for everything, Excel and
// CSV when it has tables, PowerPoint when it has slides (in the card's brand colours). Hidden until the card has a result.

type Format = 'docx' | 'doc' | 'xlsx' | 'xls' | 'csv' | 'pptx'
const FORMATS: { format: Format; label: string; tables?: boolean; slides?: boolean }[] = [
  { format: 'pptx', label: 'PowerPoint (.pptx)', slides: true },
  { format: 'docx', label: 'Word (.docx)' },
  { format: 'doc', label: 'Word 97-2003 (.doc)' },
  { format: 'xlsx', label: 'Excel (.xlsx)', tables: true },
  { format: 'xls', label: 'Excel 97-2003 (.xls)', tables: true },
  { format: 'csv', label: 'CSV', tables: true },
]

interface ExportInfo { title: string; tables: number; slides: number; createdAt: string | null }

/** "Proposal POS: Toko Maju Jaya" → "proposal-pos-toko-maju-jaya.docx", as the API names it. */
const exportName = (title: string, format: Format) =>
  `${title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'hasil-naya'}.${format}`

export function TaskExports({ task, version }: { task: Task; version: number }) {
  const [info, setInfo] = useState<ExportInfo | null>(null)
  const [busy, setBusy] = useState<Format | null>(null)
  const [error, setError] = useState<string | null>(null)
  const base = `/api/tasks/${encodeURIComponent(task.id ?? '')}/export`
  const board = task.board ? `board=${encodeURIComponent(task.board)}` : ''
  useEffect(() => {
    if (!task.id) return
    let active = true
    void apiFetch(`${base}${board ? `?${board}` : ''}`).then(async (response) => {
      const data = await response.json().catch(() => undefined) as ExportInfo | undefined
      if (active) setInfo(response.ok && data ? data : null)
    }).catch(() => { if (active) setInfo(null) })
    return () => { active = false }
  }, [base, board, task.id, version])
  if (!info) return null

  async function download(format: Format) {
    setBusy(format)
    setError(null)
    const response = await apiFetch(`${base}?format=${format}${board ? `&${board}` : ''}`).catch(() => null)
    setBusy(null)
    if (!response?.ok) {
      const data = await response?.json().catch(() => undefined) as { error?: string } | undefined
      setError(data?.error ?? 'File belum bisa dibuat. Coba lagi sebentar lagi.')
      return
    }
    const url = URL.createObjectURL(await response.blob())
    const link = Object.assign(document.createElement('a'), { href: url, download: exportName(info!.title, format) })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  return <section className="task-section">
    <p className="eyebrow">UNDUH HASIL</p>
    <p className="muted">Dari hasil agent terakhir{info.createdAt ? ` (${formatDateTime(info.createdAt)})` : ''}{info.slides ? `; ${info.slides} slide` : ''}{info.tables ? `; ${info.tables} tabel jadi sheet Excel` : ''}.</p>
    <div className="review-actions">{FORMATS.filter((item) => (!item.tables || info.tables > 0) && (!item.slides || info.slides > 0)).map((item) =>
      <button type="button" key={item.format} className="chip chip-button" disabled={busy !== null} onClick={() => void download(item.format)}>{busy === item.format ? 'Membuat…' : item.label}</button>)}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>
}
