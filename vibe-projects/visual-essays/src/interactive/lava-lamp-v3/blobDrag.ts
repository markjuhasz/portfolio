import type { Blob } from '../lava-lamp/scene'
import { blobVisualRadius } from './blobVisualReach'

const HIT_SCALE = 0.92

/** Topmost blob under pointer (editorial-engine style). */
export function hitTestBlob(blobs: Blob[], docX: number, docY: number): number {
  for (let i = blobs.length - 1; i >= 0; i--) {
    const b = blobs[i]
    const r = blobVisualRadius(b.radius) * HIT_SCALE
    const dx = docX - b.x
    const dy = docY - b.y
    if (dx * dx + dy * dy <= r * r) return i
  }
  return -1
}
