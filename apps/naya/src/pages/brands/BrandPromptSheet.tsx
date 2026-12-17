import { Info, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../api.ts'
import { Button, CARD_ICON, CONTROL_ICON, CopyButton, Dialog, Skeleton } from '../../components/ny-ui/index.ts'
import { StatePanel } from '../../design/ny-ui.tsx'
import { formatDateTime, formatRelative } from '../../format.ts'
import { describeFailure } from '../../request-state.ts'
import type { Brand } from './brand-model.ts'

// "Pratinjau prompt AI" (Fase 6A, R-F6 #10): what the agents read for this brand, GET /api/brands/:id/prompt as
// before, now in a right-hand sheet with a copy button, a loading skeleton, and an error with "Coba lagi". The
// prompt is built from the brand as last saved, never from the form, and the sheet says so.

type PromptState = { status: 'pending' } | { status: 'ready'; prompt: string } | { status: 'failed'; message: string }

async function loadPrompt(id: string, signal: AbortSignal): Promise<PromptState> {
  try {
    const response = await apiFetch(`/api/brands/${id}/prompt`, { signal })
    const data = await response.json().catch(() => undefined) as { prompt?: string; error?: string } | undefined
    return response.ok && data?.prompt ? { status: 'ready', prompt: data.prompt } : { status: 'failed', message: describeFailure(response.status, data?.error) }
  } catch {
    return { status: 'failed', message: describeFailure(undefined) }
  }
}

export function BrandPromptSheet({ brand, dirty, onClose }: { brand: Brand; dirty: boolean; onClose: () => void }) {
  const [state, setState] = useState<PromptState>({ status: 'pending' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void loadPrompt(brand.id, controller.signal).then((next) => { if (!controller.signal.aborted) setState(next) })
    return () => controller.abort()
  }, [brand.id, attempt])
  const retry = () => { setState({ status: 'pending' }); setAttempt((value) => value + 1) }

  return <Dialog variant="sheet" className="ny-brand-prompt-sheet" onOpenChange={(open) => { if (!open) onClose() }} title="Pratinjau prompt AI"
    eyebrow={<span className="ny-brand-prompt-crumb" title={brand.name}>{brand.name}</span>} closeLabel="Tutup pratinjau prompt">
    <div className="ny-brand-prompt" aria-busy={state.status === 'pending' || undefined}>
      <div className="ny-note"><Info {...CARD_ICON}/><p>
        Pratinjau ini memakai versi yang terakhir disimpan{brand.updatedAt ? <> (<span title={formatDateTime(brand.updatedAt)}>{formatRelative(brand.updatedAt)}</span>)</> : null}, persis seperti yang dibaca agent.
        {dirty ? ' Perubahan di form yang belum disimpan tidak ikut; simpan dulu untuk melihatnya di sini.' : ' Perubahan baru terbaca agent setelah disimpan.'}
      </p></div>
      {state.status === 'pending' && <>
        <p className="ny-sr-only" role="status">Memuat prompt…</p>
        <div className="ny-brand-prompt-skeleton" aria-hidden="true">
          {[92, 74, 88, 60, 81, 45, 70].map((width, at) => <Skeleton key={at} width={`${width}%`} height={12}/>)}
        </div>
      </>}
      {state.status === 'failed' && <StatePanel title="Prompt belum bisa dimuat" tone="danger" alert
        action={<Button onClick={retry} icon={<RefreshCw {...CONTROL_ICON}/>}>Coba lagi</Button>}>{state.message}</StatePanel>}
      {state.status === 'ready' && <section className="ny-brand-prompt-body" aria-labelledby="ny-brand-prompt-title">
        <div className="ny-brand-prompt-head">
          <h3 id="ny-brand-prompt-title" className="ny-section-title">Yang dibaca agent</h3>
          <CopyButton text={state.prompt} label="Salin prompt"/>
        </div>
        <pre className="ny-brand-prompt-text" tabIndex={0} aria-label="Isi prompt">{state.prompt}</pre>
      </section>}
    </div>
  </Dialog>
}
