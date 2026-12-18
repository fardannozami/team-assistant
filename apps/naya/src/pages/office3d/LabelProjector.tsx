import { useFrame } from '@react-three/fiber'
import { useMemo, type RefObject } from 'react'
import * as THREE from 'three'
import type { Registry } from './registry.ts'

/**
 * Screen-space labels: each frame, project every anchor into the canvas and move its DOM label
 * there directly (no React re-render). Labels live outside the Canvas, so they unmount cleanly
 * and use the page's own styles and focus handling. `below` is chrome over the top of the scene (the
 * floor tabs): labels stay under its bottom edge, so none covers it or takes its clicks.
 */
export function LabelProjector({ anchors, labels, below }: { anchors: Registry<THREE.Object3D>; labels: Registry<HTMLElement>; below?: RefObject<HTMLElement | null> }) {
  const point = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    const chrome = below?.current
    const minTop = chrome ? chrome.offsetTop + chrome.offsetHeight + 4 : 4
    const projected: { element: HTMLElement; x: number; y: number; depth: number }[] = []
    for (const [key, object] of anchors.current) {
      const element = labels.current.get(key)
      if (!element) continue
      let shown = true
      for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) { shown = false; break }
      object.getWorldPosition(point).project(camera)
      const visible = shown && point.z < 1 && Math.abs(point.x) <= 1.1 && Math.abs(point.y) <= 1.1
      element.style.visibility = visible ? 'visible' : 'hidden'
      if (visible) projected.push({ element, x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, depth: point.z })
    }
    // Nearest labels keep their spot; a farther label that would overlap one already placed is
    // lifted above it, so every agent stays readable and clickable. Where lifting would pass the
    // top bound (minTop), it goes below the labels in its way instead.
    projected.sort((a, b) => a.depth - b.depth)
    const placed: { left: number; right: number; top: number; bottom: number }[] = []
    for (const label of projected) {
      const width = label.element.offsetWidth
      const height = label.element.offsetHeight
      const x = Math.min(Math.max(label.x, width / 2 + 4), size.width - width / 2 - 4)
      const left = x - width / 2
      const right = x + width / 2
      const hitAt = (bottom: number) => placed.find((box) => left < box.right && right > box.left && bottom - height < box.bottom && bottom > box.top)
      const start = Math.max(label.y, minTop + height)
      let bottom = start
      for (let guard = 0; guard < 6; guard += 1) {
        const hit = hitAt(bottom)
        if (!hit) break
        bottom = hit.top - 4
      }
      if (bottom - height < minTop) {
        bottom = start
        for (let guard = 0; guard < 12; guard += 1) {
          const hit = hitAt(bottom)
          if (!hit) break
          bottom = hit.bottom + 4 + height
        }
      }
      placed.push({ left, right, top: bottom - height, bottom })
      label.element.style.transform = `translate(${x}px, ${bottom}px) translate(-50%, -100%)`
      label.element.style.zIndex = String(Math.round((1 - label.depth) * 10_000))
    }
  })
  return null
}
