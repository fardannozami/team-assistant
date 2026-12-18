import { Maximize2 } from 'lucide-react'
import { useMe } from '../../access.ts'
import { Button, CONTROL_ICON, Dialog } from '../../components/ny-ui/index.ts'
import type { Page } from '../../routes.ts'
import { BoardPage } from '../board/BoardPage.tsx'
import { CalendarOverlayView } from '../Calendar.tsx'
import { AgentChat } from '../Chat.tsx'
import { TokenUsage } from '../TokenUsage.tsx'
import { OVERLAY_TITLE } from './office-chrome.ts'
import { leadAgent, OVERLAYS, type OverlayKind } from './office-prefs.ts'

/**
 * Papan Tugas, the cron calendar, token usage or "Tanya Naya" over the office, without leaving it (Kantor K-1):
 * a right sheet (ny-ui Dialog, `variant="sheet"`), so focus stays inside, Escape or the X closes it, and focus
 * goes back to the toolbar button that opened it. Widths per overlay are in ny-office.css.
 * Papan Tugas is the redesigned board (K-3: BoardPage, with its TaskDetailDrawer and InstructionModal), shown
 * as is; ny-office.css fits it into the sheet. The other three keep their components; their legacy classes
 * are restyled under `.ny-office-legacy` (system font, --ny-* colours) without touching those files.
 */
export function OfficeOverlay({ kind, onClose, onNavigate }: { kind: OverlayKind; onClose: () => void; onNavigate?: (page: Page) => void }) {
  const { page } = OVERLAYS[kind]
  const title = OVERLAY_TITLE[kind]
  const full = onNavigate && page
    ? <Button className="ny-office-sheet-full" icon={<Maximize2 {...CONTROL_ICON}/>} onClick={() => onNavigate(page)}><span className="ny-office-sheet-full-label">Buka halaman penuh</span></Button>
    : undefined
  return <Dialog variant="sheet" className={`ny-office-sheet ny-office-sheet--${kind}`} title={title} closeLabel={`Tutup ${title}`} actions={full}
    onOpenChange={(open) => { if (!open) onClose() }}
    returnFocus={() => document.querySelector<HTMLElement>(`[data-office-overlay="${kind}"]`)}>
    {kind === 'tasks' ? <BoardPage/> : <div className="ny-office-legacy">{kind === 'calendar' ? <CalendarOverlayView/> : kind === 'chat' ? <ChatOverlay/> : <TokenUsage/>}</div>}
  </Dialog>
}

/** "Tanya Naya": the command center chat with the lead agent. */
function ChatOverlay() {
  const me = useMe()
  const lead = leadAgent(me?.can.chat ?? [])
  if (!lead) return <p className="muted">Belum ada agent yang bisa Anda ajak chat. Admin perlu menambahkan agent ke agents.json di server Naya, dan peran Anda perlu diizinkan di policy.json.</p>
  return <AgentChat agent={lead} intro={`Selamat datang. Ada arahan apa untuk ${lead === 'naya' ? 'Naya' : lead} hari ini? Contoh: "Carikan 20 prospek FMCG Jakarta dan buatkan tugasnya untuk PM".`}/>
}
