import { Download, Eye, EyeOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../../api.ts'
import { Button, CARD_ICON, CONTROL_ICON } from '../../../components/ny-ui/index.ts'
import { formatDateTime } from '../../../format.ts'
import { Markdown } from '../../../markdown.tsx'
import type { Task } from '../../../types.ts'
import { fileSize, isText, type Attachment } from '../../taskboard/task-labels.ts'

// The agent's work: its result as a document, the result as a file, and the files it attached (G-18).
// Same requests and rules as the legacy TaskExports / TaskAttachments, in the drawer's own markup.

/** The result of the card as a document (react-markdown; photos named in it show as thumbnails). `note` goes under it. */
export function ResultMarkdownViewer({ text, note }: { text: string; note?: string }) {
  return <section className="ny-section" aria-labelledby="ny-result-title">
    <h3 id="ny-result-title" className="ny-section-title">Hasil Kerja</h3>
    <Markdown className="ny-prose" text={text}/>
    {note && <p className="ny-hint">{note}</p>}
  </section>
}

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

/** "Proposal POS: Toko Maju Jaya" becomes "proposal-pos-toko-maju-jaya.docx", as the API names it. */
const exportName = (title: string, format: Format) =>
  `${title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'hasil-naya'}.${format}`

/** Download the result as Word for everything, Excel and CSV when it has tables, PowerPoint when it has slides. Hidden until there is a result. */
export function ResultDownloads({ task, version }: { task: Pick<Task, 'id' | 'board'>; version: number }) {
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

  return <section className="ny-section" aria-labelledby="ny-download-title">
    <h3 id="ny-download-title" className="ny-section-title">Unduh Hasil</h3>
    <p className="ny-hint">Dari hasil agent terakhir{info.createdAt ? ` (${formatDateTime(info.createdAt)})` : ''}{info.slides ? `; ${info.slides} slide` : ''}{info.tables ? `; ${info.tables} tabel jadi sheet Excel` : ''}.</p>
    <div className="ny-button-row">{FORMATS.filter((item) => (!item.tables || info.tables > 0) && (!item.slides || info.slides > 0)).map((item) =>
      <Button key={item.format} disabled={busy !== null} icon={<Download {...CONTROL_ICON}/>} onClick={() => void download(item.format)}>{busy === item.format ? 'Membuat…' : item.label}</Button>)}
    </div>
    {error && <p className="ny-form-error" role="alert">{error}</p>}
  </section>
}

/** Files the agent attached to the card (its deliverables): read text here, download anything. */
export function ResultAttachments({ task, version }: { task: Pick<Task, 'id' | 'board'>; version: number }) {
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
    if (open?.id === file.id) { setOpen(null); return }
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

  return <section className="ny-section" aria-labelledby="ny-attachments-title">
    <h3 id="ny-attachments-title" className="ny-section-title">Lampiran <span className="ny-num">({files.length})</span></h3>
    <ul className="ny-attachments">{files.map((file) => <li key={file.id} className="ny-attachment">
      <div className="ny-attachment-row">
        <span className="ny-attachment-name"><b>{file.filename}</b><small>{fileSize(file.size)}{file.createdAt ? ` · ${formatDateTime(file.createdAt)}` : ''}</small></span>
        <span className="ny-button-row">
          {isText(file) && <Button aria-expanded={open?.id === file.id} icon={open?.id === file.id ? <EyeOff {...CARD_ICON}/> : <Eye {...CARD_ICON}/>} onClick={() => void view(file)}>{open?.id === file.id ? 'Tutup' : 'Lihat'}</Button>}
          <Button icon={<Download {...CARD_ICON}/>} onClick={() => void download(file)}>Unduh</Button>
        </span>
      </div>
      {open?.id === file.id && <pre className="ny-attachment-text">{open.text}</pre>}
    </li>)}</ul>
    {error && <p className="ny-form-error" role="alert">{error}</p>}
  </section>
}
