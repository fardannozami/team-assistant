/** A pulsing placeholder bar (hidden from screen readers; the page announces loading in words). */
export function Skeleton({ width, height = 12 }: { width?: string; height?: number }) {
  return <span className="ny-skeleton" style={{ height, ...(width ? { width } : {}) }} aria-hidden="true"/>
}
