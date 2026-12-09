import { useRef, useState, type ClipboardEvent } from 'react'
import { NAYA_IMAGE_MAX } from '@repo/shared/naya-images'
import { apiPost } from './access.ts'

// Photos on an instruction, a feedback note or an answer to the agent. Each is uploaded on its own
// (POST /api/media) and the form sends its text with "[gambar:<id>]" markers (withImageMarkers), which
// the agent sees as images and the card shows as thumbnails.

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_BYTES = 5 * 1024 * 1024

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })
}

/** The images a form attaches: upload, paste into its text box, remove. */
export function useImageAttachments() {
  const [ids, setIdsState] = useState<string[]>([])
  // The list as of now, for an upload loop that outlives the render it started in.
  const current = useRef<string[]>([])
  const setIds = (next: string[]) => { current.current = next; setIdsState(next) }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const add = async (files: File[]) => {
    const images = files.filter((file) => IMAGE_TYPES.includes(file.type))
    if (!images.length) { setError('Pilih gambar PNG, JPEG, WebP, atau GIF.'); return }
    setError(undefined)
    setBusy(true)
    for (const file of images) {
      if (current.current.length >= NAYA_IMAGE_MAX) { setError(`Maksimal ${NAYA_IMAGE_MAX} gambar.`); break }
      if (file.size > MAX_BYTES) { setError(`${file.name} lebih dari 5 MB.`); continue }
      try {
        const result = await apiPost<{ id: string }>('/api/media', { dataUrl: await readDataUrl(file) })
        if (!result.ok) { setError(result.message); continue }
        if (current.current.length < NAYA_IMAGE_MAX) setIds([...current.current, result.data.id])
      } catch (failure) {
        setError((failure as Error).message)
      }
    }
    setBusy(false)
  }
  /** For the text box: a pasted screenshot is attached instead of pasted as nothing. */
  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.items].filter((item) => item.type.startsWith('image/')).map((item) => item.getAsFile()).filter((file): file is File => file !== null)
    if (!files.length) return
    event.preventDefault()
    void add(files)
  }
  return {
    ids, busy, error, onPaste,
    add: (files: File[]) => void add(files),
    remove: (id: string) => setIds(current.current.filter((item) => item !== id)),
    clear: () => { setIds([]); setError(undefined) },
  }
}

export type ImageAttachments = ReturnType<typeof useImageAttachments>

