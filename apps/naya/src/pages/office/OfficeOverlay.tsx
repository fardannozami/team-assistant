import { useEffect, useRef } from 'react'
import { useMe } from '../../access.ts'
import type { Page } from '../../routes.ts'
import { CalendarOverlayView } from '../Calendar.tsx'
import { AgentChat } from '../Chat.tsx'
import { TaskBoard } from '../TaskBoard.tsx'
import { TokenUsage } from '../TokenUsage.tsx'
import { leadAgent, OVERLAYS, type OverlayKind } from './office-prefs.ts'

/** Task Board, the cron calendar or token usage shown over the office, without leaving it. */
export function OfficeOverlay({ kind, onClose, onNavigate }: { kind: OverlayKind; onClose: () => void; onNavigate?: (page: Page) => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { closeRef.current?.focus() }, [kind])
  const { title, page } = OVERLAYS[kind]
  return <section className={`office-overlay overlay-${kind}`} role="dialog" aria-modal="false" aria-labelledby="office-overlay-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
    <header className="office-overlay-head">
      <h2 id="office-overlay-title">{title}</h2>
      {onNavigate && page && <button type="button" className="refresh-button" onClick={() => onNavigate(page)}>Buka halaman penuh ↗</button>}
      <button type="button" ref={closeRef} className="icon-button" onClick={onClose} aria-label={`Tutup ${title}`}>✕</button>
    </header>
    <div className="office-overlay-body">{kind === 'tasks' ? <TaskBoard/> : kind === 'calendar' ? <CalendarOverlayView/> : kind === 'chat' ? <ChatOverlay/> : <TokenUsage/>}</div>
  </section>
}

/** "Tanya Naya": the command center chat with the lead agent. */
function ChatOverlay() {
  const me = useMe()
  const lead = leadAgent(me?.can.chat ?? [])
  if (!lead) return <p className="muted">Belum ada agent yang bisa Anda ajak chat. Admin perlu menambahkan agent ke agents.json di server Naya, dan peran Anda perlu diizinkan di policy.json.</p>
  return <AgentChat agent={lead} intro={`Selamat datang. Ada arahan apa untuk ${lead === 'naya' ? 'Naya' : lead} hari ini? Contoh: "Carikan 20 prospek FMCG Jakarta dan buatkan tugasnya untuk PM".`}/>
}
