import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.ts'
import { formatDateTime } from '../../format.ts'
import type { Task } from '../../types.ts'
import { fileSize, isText, type Attachment } from './task-labels.ts'

/** Files the agent attached to the task (its deliverables): read text here, download anything. */
export function TaskAttachments({ task, version }: { task: Task; version: number }) {
  const [files, setFiles] = useState<Attachment[] | null>(null)
  const [open, setOpen] = useState<{ id: number; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const base = `/api/tasks/${encodeURIComponent(task.id ?? '')}/attachments`
  const board = task.board ? `?board=${encodeURIComponent(task.board)}` : ''
  useEffect(() => {
    if (!task.id) return
    let active = true
    void apiFetch(`${base}${board}`).then(async (response) => {
      const data = await response.json().catch(() => undefined) as { attachments?: Attachment[] } | undefined
      if (active) setFiles(response.ok ? data?.attachments ?? [] : [])
    }).catch(() => { if (active) setFiles([]) })
    return () => { active = false }
  }, [base, board, task.id, version])
  if (!files?.length) return null

  async function fetchFile(file: Attachment): Promise<Blob | null> {
    setError(null)
    const response = await apiFetch(`${base}/${file.id}${board}`).catch(() => null)
    if (!response?.ok) {
      const data = await response?.json().catch(() => undefined) as { error?: string } | undefined
      setError(data?.error ?? 'Lampiran tidak bisa dibuka.')
      return null
    }
    return response.blob()
  }
  async function view(file: Attachment) {
    if (open?.id === file.id) return setOpen(null)
    const blob = await fetchFile(file)
    if (blob) setOpen({ id: file.id, text: await blob.text() })
  }
  async function download(file: Attachment) {
    const blob = await fetchFile(file)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = Object.assign(document.createElement('a'), { href: url, download: file.filename })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  return <section className="task-section">
    <p className="eyebrow">LAMPIRAN ({files.length})</p>
    <ul className="task-attachments">{files.map((file) => <li key={file.id}>
      <div className="task-attachment-row">
        <span><b>{file.filename}</b><small>{fileSize(file.size)}{file.createdAt ? ` · ${formatDateTime(file.createdAt)}` : ''}</small></span>
        <span className="task-attachment-actions">
          {isText(file) && <button type="button" className="chip chip-button" aria-expanded={open?.id === file.id} onClick={() => void view(file)}>{open?.id === file.id ? 'Tutup' : 'Lihat'}</button>}
          <button type="button" className="chip chip-button" onClick={() => void download(file)}>Unduh</button>
        </span>
      </div>
      {open?.id === file.id && <pre className="task-text task-attachment-text">{open.text}</pre>}
    </li>)}</ul>
    {error && <p className="text-bad small-note" role="alert">{error}</p>}
  </section>
}
