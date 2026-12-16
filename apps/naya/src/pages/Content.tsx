import { PenLine, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, CONTROL_ICON, PageToolbar, Skeleton } from '../components/ny-ui/index.ts'
import { StatePanel } from '../design/ny-ui.tsx'
import { useHotkeys } from '../design/use-hotkeys.ts'
import { formatTime } from '../format.ts'
import { usePolling } from '../polling.ts'
import { ActiveFilterChips } from './board/ActiveFilterChips.tsx'
import { FilterPopover } from './board/FilterPopover.tsx'
import { KIND_META, KIND_ORDER, PLATFORM_COPY, PLATFORM_ORDER, STATUS_META, STATUS_ORDER } from './videos/content-labels.ts'
import { contentChips, EMPTY_FILTERS, filterCount, filterVideos, isFiltering, postable, toggle, type ContentFilters } from './videos/content-model.ts'
import { ContentForm } from './videos/ContentForm.tsx'
import { PlatformSettings } from './videos/PlatformSettings.tsx'
import { VideoItem } from './videos/VideoItem.tsx'
import type { Video, VideoSettings } from './videos/video-model.ts'

// Konten (Owner/Admin, guard see.videos; Fase 5B, NAYA_REDESIGN_RULES.md §5.3 + R-F5): a topic for a blog
// article, a social post or a reel goes into one queue; video-worker on the server has Claude Code write it
// and design its image (HTML rendered to JPEG) or, for a reel, render a 9:16 video with HyperFrames and an
// Indonesian voiceover. Desktop: form + platform settings on the left (40%), the list on the right (60%).

const PAGE = 'Konten'

/** Placeholder cards while the list loads (hidden from screen readers; the live region says "Memuat"). */
function ContentSkeleton() {
  return <div className="ny-content-items" aria-hidden="true">
    {[0, 1, 2].map((at) => <span key={at} className="ny-content-card ny-content-card--skeleton">
      <span className="ny-content-meta"><Skeleton width="64px" height={20}/><Skeleton width="56px" height={20}/></span>
      <Skeleton width={`${78 - at * 12}%`} height={16}/>
      <Skeleton width="40%" height={10}/>
      <Skeleton width="100%" height={at === 0 ? 120 : 48}/>
    </span>)}
  </div>
}

export function Content() {
  const list = usePolling<{ videos: Video[]; fetchedAt: string }>('/api/videos', 10_000)
  const settingsRequest = usePolling<VideoSettings>('/api/videos/settings', 0)
  const [savedSettings, setSavedSettings] = useState<VideoSettings>()
  const settings = savedSettings ?? (settingsRequest.status === 'ready' ? settingsRequest.data : undefined)
  const [filters, setFilters] = useState<ContentFilters>(EMPTY_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [manual, setManual] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const topicRef = useRef<HTMLTextAreaElement>(null)

  useHotkeys({ '/': () => searchRef.current?.focus(), f: () => setFilterOpen((open) => !open) })

  const videos = list.status === 'ready' ? list.data.videos : []
  const shown = filterVideos(videos, filters)
  const stale = list.status === 'ready' && Boolean(list.stale)
  const fetchedAt = list.status === 'ready' ? list.data.fetchedAt : undefined
  const count = filterCount(filters)
  const filtering = isFiltering(filters)
  const canPost = postable(settings)

  const refreshNow = () => { setManual(true); list.refresh() }
  // Say how a refresh the person asked for went, once it has.
  useEffect(() => {
    if (!manual || list.refreshing) return
    setManual(false)
    setAnnouncement(list.status !== 'ready' || list.stale ? 'Gagal memuat ulang daftar konten.' : `Daftar konten diperbarui ${formatTime(list.data.fetchedAt)}.`)
  }, [manual, list])

  const apply = (next: ContentFilters) => {
    setFilters(next)
    setAnnouncement(`${filterVideos(videos, next).length} konten ditampilkan.`)
  }
  const reset = () => apply({ ...EMPTY_FILTERS })
  const retry = <Button onClick={refreshNow} disabled={manual && list.refreshing} icon={<RefreshCw {...CONTROL_ICON} className={manual && list.refreshing ? 'ny-spin' : undefined}/>}>Coba lagi</Button>

  let body
  if (list.status === 'pending') body = <ContentSkeleton/>
  else if (list.status === 'failed') {
    body = <StatePanel title="Daftar konten belum bisa dimuat" tone="danger" alert action={retry}>{list.message || 'API daily tidak bisa dihubungi.'} Naya mencoba lagi otomatis.</StatePanel>
  } else if (videos.length === 0) {
    body = <StatePanel title="Belum ada konten" action={<Button icon={<PenLine {...CONTROL_ICON}/>} onClick={() => topicRef.current?.focus()}>Tulis topik pertama</Button>}>
      Konten yang Anda buat muncul di sini: artikel blog, post media sosial, dan video Reels, lengkap dengan status posting ke tiap platform.
    </StatePanel>
  } else if (shown.length === 0) {
    body = <div className="ny-list-empty"><p>Tidak ada konten yang cocok dengan filter saat ini.</p><button type="button" className="ny-link-button" onClick={reset}>Reset filter</button></div>
  } else {
    body = <div className="ny-content-items">{shown.map((video) => <VideoItem key={video.id} video={video} canPost={canPost} onChanged={list.refresh}/>)}</div>
  }

  return <div className="ny-page ny-page--content">
    <p className="ny-sr-only" role="status" aria-live="polite">{list.status === 'pending' ? 'Memuat daftar konten…' : announcement}</p>
    <PageToolbar heading={PAGE}
      search={{ id: 'ny-content-search', value: filters.query, onChange: (query) => apply({ ...filters, query }), label: 'Cari konten', placeholder: 'Cari topik, judul, caption…', inputRef: searchRef, shortcut: true }}
      filter={<FilterPopover open={filterOpen} onOpenChange={setFilterOpen} label="Filter konten" count={count} onReset={reset} sections={[
        { id: 'kind', legend: 'Jenis', options: KIND_ORDER.map((value) => ({ value, label: KIND_META[value].label })), selected: filters.kinds, onToggle: (value) => apply({ ...filters, kinds: toggle(filters.kinds, value as Video['kind']) }) },
        { id: 'status', legend: 'Status', options: STATUS_ORDER.map((value) => ({ value, label: STATUS_META[value].label })), selected: filters.statuses, onToggle: (value) => apply({ ...filters, statuses: toggle(filters.statuses, value as Video['status']) }) },
        { id: 'platform', legend: 'Platform', options: PLATFORM_ORDER.map((value) => ({ value, label: PLATFORM_COPY[value].name })), selected: filters.platforms, onToggle: (value) => apply({ ...filters, platforms: toggle(filters.platforms, value as typeof PLATFORM_ORDER[number]) }),
          hint: 'Konten yang sudah, sedang, atau gagal dikirim ke platform itu.' },
      ]}/>}
      sync={list.status === 'pending' ? undefined : { fetchedAt, stale, busy: manual && list.refreshing, onRefresh: refreshNow, scope: PAGE }}
      chips={<ActiveFilterChips chips={contentChips(filters)} onChange={apply} onReset={reset}/>}/>

    {stale && <div className="ny-banner" data-tone="warning" role="alert">
      <span>Gagal memuat ulang daftar konten. Menampilkan data terakhir{fetchedAt ? <> pukul <span className="ny-num">{formatTime(fetchedAt)}</span></> : null}.</span>
      <button type="button" className="ny-link-button" onClick={refreshNow}>Coba lagi</button>
    </div>}

    <div className="ny-content-layout">
      <div className="ny-content-side">
        <ContentForm settings={settings} topicRef={topicRef} onCreated={list.refresh}/>
        <PlatformSettings settings={settings} pending={settingsRequest.status === 'pending'} failure={settingsRequest.status === 'failed' ? settingsRequest.message : undefined}
          retrying={settingsRequest.refreshing} onRetry={settingsRequest.refresh} onSaved={setSavedSettings}/>
      </div>
      <section className="ny-content-list" aria-labelledby="ny-content-list-title" aria-busy={list.status === 'pending' || undefined}>
        <div className="ny-content-list-head">
          <h2 id="ny-content-list-title" className="ny-content-panel-title">Daftar konten</h2>
          {list.status === 'ready' && videos.length > 0 && <span className="ny-content-count ny-num">{filtering ? `${shown.length} dari ${videos.length}` : `${videos.length} konten`}</span>}
        </div>
        {body}
      </section>
    </div>
  </div>
}
