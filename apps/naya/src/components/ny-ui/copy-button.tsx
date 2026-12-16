import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from './button.tsx'
import { CONTROL_ICON } from './icon.ts'

/**
 * Copies `text` to the clipboard. For two seconds the button says "Tersalin" with a lucide `Check` (never a
 * glyph); when the browser refuses, a short alert asks to copy by hand. Konten (5B) and Job Analyzer (5C).
 */
export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setError(false)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      setError(true)
    }
  }
  return <>
    <Button className={className} onClick={copy} icon={copied ? <Check {...CONTROL_ICON}/> : <Copy {...CONTROL_ICON}/>} data-copied={copied || undefined}>
      {copied ? 'Tersalin' : label}
    </Button>
    {error && <p className="ny-form-error ny-copy-error" role="alert">Tidak bisa menyalin; pilih teksnya lalu salin manual.</p>}
  </>
}
