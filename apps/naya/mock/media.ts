// Pictures and videos for mock mode, drawn in the browser: SVG for covers, posts, screenshots and
// card photos; a few seconds of canvas animation recorded as WebM for reels.

const escape = (text: string) => text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!)

/** Splits text into lines of at most `width` characters, on word boundaries. */
function wrap(text: string, width: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && `${line} ${word}`.length > width) { lines.push(line); line = word } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines.length > maxLines ? [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1]}…`] : lines
}

const PALETTES = [
  ['#1F6FEB', '#0B1F3A', '#F5B700'],
  ['#6B3E26', '#2B1810', '#E8D5B7'],
  ['#0E9F6E', '#064E3B', '#FDE68A'],
  ['#7C3AED', '#1E1B4B', '#F9A8D4'],
  ['#DC2626', '#3F0D12', '#FDBA74'],
]
const paletteOf = (seed: string) => PALETTES[[...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % PALETTES.length]!

/** A designed-looking card: gradient, shapes, a label, a headline and a footer. */
export function posterSvg({ width, height, label, title, footer, seed }: { width: number; height: number; label: string; title: string; footer: string; seed: string }): string {
  const [main, dark, accent] = paletteOf(seed)
  const size = Math.round(width / 13)
  const lines = wrap(title, Math.max(12, Math.round(width / size * 1.7)), 5)
  // Below the label, centred in the space above the footer.
  const top = Math.max(height * 0.08 + size * 1.5, height * 0.45 - (lines.length * size * 1.15) / 2)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${main}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  <circle cx="${width * 0.86}" cy="${height * 0.14}" r="${width * 0.22}" fill="${accent}" opacity="0.18"/>
  <circle cx="${width * 0.1}" cy="${height * 0.92}" r="${width * 0.3}" fill="#ffffff" opacity="0.06"/>
  <rect x="${width * 0.07}" y="${height * 0.08}" rx="${size * 0.3}" width="${label.length * size * 0.36 + size}" height="${size * 0.9}" fill="${accent}"/>
  <text x="${width * 0.07 + size * 0.5}" y="${height * 0.08 + size * 0.62}" font-family="Inter, system-ui, sans-serif" font-size="${size * 0.5}" font-weight="700" fill="${dark}">${escape(label.toUpperCase())}</text>
  ${lines.map((line, index) => `<text x="${width * 0.07}" y="${top + index * size * 1.15 + size}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="${size}" font-weight="800" fill="#ffffff">${escape(line)}</text>`).join('\n  ')}
  <rect x="${width * 0.07}" y="${height * 0.86}" width="${width * 0.12}" height="${size * 0.12}" fill="${accent}"/>
  <text x="${width * 0.07}" y="${height * 0.93}" font-family="Inter, system-ui, sans-serif" font-size="${size * 0.42}" fill="#ffffff" opacity="0.85">${escape(footer)}</text>
</svg>`
}

/** A screenshot of a job posting's section, as a job board might show it. */
export function screenshotSvg(section: string, title: string): string {
  const rows: Record<string, [string, string][]> = {
    job: [['Judul', title], ['Budget', '$30–45/hr · Hourly'], ['Durasi', '1 to 3 months'], ['Level', 'Expert']],
    jobInfo: [['Connects', '16'], ['Posted', '3 hours ago'], ['Category', 'UI/UX Design']],
    client: [['Payment', 'Verified ✓'], ['Total spent', '$40K+'], ['Hire rate', '72%'], ['Rating', '4.9 (23 reviews)'], ['Location', 'United States']],
    competition: [['Proposals', '10 to 15'], ['Interviewing', '2'], ['Invites sent', '5'], ['Last viewed', '1 hour ago']],
  }
  const list = rows[section] ?? rows.job!
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${120 + list.length * 64}" viewBox="0 0 900 ${120 + list.length * 64}">
  <rect width="100%" height="100%" fill="#ffffff"/><rect width="100%" height="64" fill="#14A800"/>
  <text x="32" y="42" font-family="Inter, system-ui, sans-serif" font-size="24" font-weight="700" fill="#ffffff">Job board · ${escape(section)}</text>
  ${list.map(([key, value], index) => `<text x="32" y="${116 + index * 64}" font-family="Inter, system-ui, sans-serif" font-size="20" fill="#5e6d55">${escape(key)}</text><text x="260" y="${116 + index * 64}" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="600" fill="#001e00">${escape(value.slice(0, 48))}</text><line x1="32" x2="868" y1="${136 + index * 64}" y2="${136 + index * 64}" stroke="#e4ebe4"/>`).join('\n  ')}
</svg>`
}

/** A photo attached to a feedback note: a quick wireframe sketch. */
export function sketchSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="#fbf8f1"/>
  <g fill="none" stroke="#2b2b2b" stroke-width="4" stroke-linecap="round">
    <rect x="60" y="50" width="680" height="500" rx="16"/><path d="M60 120h680"/><rect x="100" y="160" width="250" height="160" rx="10"/>
    <path d="M400 175h280M400 215h220M400 255h250"/><rect x="100" y="360" width="160" height="56" rx="28"/><path d="M300 380h380M300 420h300"/>
  </g>
  <text x="400" y="520" text-anchor="middle" font-family="Comic Sans MS, cursive" font-size="28" fill="#d6336c">retur barang di sini →</text>
</svg>`
}

export const svgBlob = (svg: string) => new Blob([svg], { type: 'image/svg+xml' })

/** A data URL (an uploaded photo) back to its bytes. */
export function dataUrlBlob(dataUrl: string): Blob {
  const [head, data = ''] = dataUrl.split(',')
  const type = /data:([^;]+)/.exec(head ?? '')?.[1] ?? 'application/octet-stream'
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
  return new Blob([bytes], { type })
}

const reels = new Map<string, Promise<Blob>>()

/** A short vertical clip (WebM) with the reel's title, recorded from a canvas; made once per reel. */
export function reelBlob(id: string, title: string, seconds = 4): Promise<Blob> {
  const cached = reels.get(id)
  if (cached) return cached
  const made = recordReel(title, seconds)
  reels.set(id, made)
  made.catch(() => reels.delete(id))
  return made
}

function recordReel(title: string, seconds: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 640
  const context = canvas.getContext('2d')
  if (!context || typeof MediaRecorder === 'undefined' || !('captureStream' in canvas)) return Promise.reject(new Error('Browser ini tidak bisa membuat video demo.'))
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((candidate) => MediaRecorder.isTypeSupported(candidate))
  if (!type) return Promise.reject(new Error('Browser ini tidak bisa merekam video demo.'))
  const [main, dark, accent] = paletteOf(title)
  const lines = wrap(title, 16, 5)
  const stream = canvas.captureStream(30)
  const recorder = new MediaRecorder(stream, { mimeType: type })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
  const started = performance.now()
  let frame = 0
  const draw = () => {
    const t = (performance.now() - started) / 1000
    const gradient = context.createLinearGradient(0, 0, 360, 640)
    gradient.addColorStop(0, main!)
    gradient.addColorStop(1, dark!)
    context.fillStyle = gradient
    context.fillRect(0, 0, 360, 640)
    context.fillStyle = accent!
    context.globalAlpha = 0.25
    context.beginPath()
    context.arc(300 - t * 30, 120 + Math.sin(t * 2) * 20, 110, 0, Math.PI * 2)
    context.fill()
    context.globalAlpha = 1
    context.font = '800 30px "Plus Jakarta Sans", Inter, system-ui, sans-serif'
    context.fillStyle = '#ffffff'
    lines.forEach((line, index) => {
      const show = Math.min(1, Math.max(0, t * 2 - index * 0.4))
      context.globalAlpha = show
      context.fillText(line, 28, 250 + index * 40 + (1 - show) * 20)
    })
    context.globalAlpha = 1
    context.fillStyle = accent!
    context.fillRect(28, 590, (304 * t) / seconds, 6)
    context.font = '600 14px Inter, system-ui, sans-serif'
    context.fillStyle = '#ffffff'
    context.fillText('DEMO · mock Naya', 28, 570)
    frame = requestAnimationFrame(draw)
  }
  return new Promise((resolve, reject) => {
    recorder.onstop = () => {
      cancelAnimationFrame(frame)
      stream.getTracks().forEach((track) => track.stop())
      if (chunks.length) resolve(new Blob(chunks, { type: type.split(';')[0] }))
      else reject(new Error('Rekaman video demo kosong.'))
    }
    draw()
    recorder.start(250)
    setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), seconds * 1000)
  })
}
