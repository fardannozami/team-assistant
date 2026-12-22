/**
 * A pulsing placeholder (hidden from screen readers; the page announces loading in words). A bar by default
 * (4px corners, also the shape of a badge), 12px tall unless `height` says otherwise. `shape="control"` stands in
 * for a button or a field: the control scale's height (32px, 44px on phones) and corners, so the real control
 * takes its place without a jump. `"circle"` is an avatar or a step. The pulse uses the --ny-* surface tokens
 * and stops under `prefers-reduced-motion`.
 */
export function Skeleton({ width, height, shape = 'bar', className }: { width?: string; height?: number; shape?: 'bar' | 'control' | 'circle'; className?: string }) {
  const size = height ?? (shape === 'control' ? undefined : 12)
  return <span className={['ny-skeleton', className].filter(Boolean).join(' ')} data-shape={shape === 'bar' ? undefined : shape}
    style={{ ...(size !== undefined ? { height: size } : {}), ...(width ? { width } : {}) }} aria-hidden="true"/>
}
