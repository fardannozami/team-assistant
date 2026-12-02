import digdayaLogo from '../../assets/digdaya-logo.svg?raw'
import { cache, canvasTexture } from './canvas.ts'

/** The logo's viewBox. */
const LOGO_WIDTH = 163
const LOGO_HEIGHT = 44

/** Digdaya's blue, as in the blueprint. */
export const DIGDAYA_BLUE = '#1f4fd8'

/**
 * A sign face with Digdaya's logo (src/assets/digdaya-logo.svg, drawn in `currentColor`) and an
 * optional line below. `dark` is white on blue, for signs that light up at night. The logo is an
 * image, so it is drawn when it has loaded and the texture refreshes then.
 */
export function digdayaSign(subtitle = '', dark = false) {
  const key = `digdaya-${subtitle}-${dark}`
  const fresh = !cache.has(key)
  const fg = dark ? '#ffffff' : DIGDAYA_BLUE
  const texture = canvasTexture(key, 1024, 256, (ctx) => {
    ctx.fillStyle = dark ? DIGDAYA_BLUE : '#f7f5ef'
    ctx.fillRect(0, 0, 1024, 256)
    if (subtitle) {
      ctx.fillStyle = fg
      ctx.globalAlpha = 0.85
      ctx.font = '600 40px system-ui, "Segoe UI", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(subtitle, 512, 214, 960)
      ctx.globalAlpha = 1
    }
  })
  if (fresh && typeof Image !== 'undefined') {
    const image = new Image()
    image.onload = () => {
      const ctx = (texture.image as HTMLCanvasElement).getContext('2d')
      if (!ctx) return
      // The logo is 163×44: as large as fits above the subtitle, centred.
      const height = subtitle ? 140 : 190
      const width = (height * LOGO_WIDTH) / LOGO_HEIGHT
      ctx.drawImage(image, (1024 - width) / 2, subtitle ? 28 : (256 - height) / 2, width, height)
      texture.needsUpdate = true
    }
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(digdayaLogo.replaceAll('currentColor', fg))}`
  }
  return texture
}

/** A plain text plate, e.g. "POS SATPAM" or the doormat's "SELAMAT DATANG". */
export function textPlate(text: string, background: string, color: string, width = 512, height = 128) {
  return canvasTexture(`plate-${text}-${background}-${color}-${width}x${height}`, width, height, (ctx) => {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = color
    ctx.font = `800 ${Math.round(height * 0.5)}px system-ui, "Segoe UI", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, width / 2, height / 2 + 2, width - 24)
  })
}
