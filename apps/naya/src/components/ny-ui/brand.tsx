import nayaIcon from '../../assets/NAYA-icon.webp'

/**
 * Naya's mark in the app shell (top bar, menu drawer, session check): the NAYA icon (24px or 28px) beside
 * the word "NAYA" set in --ny-font-sans and --ny-text, so it stays sharp on light and dark. The image is
 * the accessible name ("Naya"); the word repeats it visually and is hidden from screen readers. `sub` adds
 * a small second line under the word (the drawer's "DIGDAYA AI STUDIO").
 */
export function BrandMark({ size = 24, sub, className }: { size?: 24 | 28; sub?: string; className?: string }) {
  return <span className={['ny-logo', className].filter(Boolean).join(' ')} data-size={size}>
    <img className="ny-logo-icon" src={nayaIcon} alt="Naya" width={size} height={size} decoding="async"/>
    <span className="ny-logo-text">
      <span className="ny-logo-word" aria-hidden="true">NAYA</span>
      {sub && <span className="ny-logo-sub">{sub}</span>}
    </span>
  </span>
}
