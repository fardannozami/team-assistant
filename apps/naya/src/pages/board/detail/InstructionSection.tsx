import { useId, useState } from 'react'
import { Skeleton } from '../../../components/ny-ui/index.ts'
import { Markdown } from '../../../markdown.tsx'
import { instructionIsLong } from './detail-model.ts'

/**
 * "Instruksi Awal" (`detail.body`, rendered as Markdown). Cards in review or done fold it to two lines
 * ("Tampilkan semua"), since the checklist and the result matter more there; other cards show it in full.
 */
export function InstructionSection({ body, folded, loading }: { body: string | undefined; folded: boolean; loading: boolean }) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const fold = folded && !expanded && instructionIsLong(body)
  return <section className="ny-section" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`} className="ny-section-title">Instruksi Awal</h3>
    {body
      ? <>
        <div id={`${id}-body`} className="ny-instruction" data-folded={fold || undefined}><Markdown className="ny-prose" text={body}/></div>
        {folded && instructionIsLong(body) && <button type="button" className="ny-link-button" aria-expanded={expanded} aria-controls={`${id}-body`} onClick={() => setExpanded((value) => !value)}>{expanded ? 'Ringkas' : 'Tampilkan semua'}</button>}
      </>
      : loading
        ? <div className="ny-skel-lines" aria-busy="true"><span className="ny-sr-only">Memuat instruksi…</span>{['96%', '88%', '64%'].map((width) => <Skeleton key={width} width={width} height={12}/>)}</div>
        : <p className="ny-hint">Tidak ada instruksi tambahan selain judul.</p>}
  </section>
}
