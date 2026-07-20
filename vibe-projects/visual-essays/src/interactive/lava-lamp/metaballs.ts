import type { Blob } from './scene'

const MERGE_DIST = 0.52
const SPLIT_RADIUS = 44
const MIN_RADIUS = 12
const MAX_RADIUS = 58

let nextBlobId = 0

export function freshBlobId(): string {
  return `blob-${nextBlobId++}`
}

/** Implicit metaball field at (x, y). */
export function metaballField(blobs: Blob[], x: number, y: number): number {
  let sum = 0
  for (const b of blobs) {
    const dx = x - b.x
    const dy = y - b.y
    const d2 = dx * dx + dy * dy
    const r2 = b.radius * b.radius
    sum += (r2 * 2.2) / (d2 + r2 * 0.1)
  }
  return sum
}

export function tryMergeBlobs(blobs: Blob[]): Blob[] {
  if (blobs.length < 2) return blobs
  const out = [...blobs]
  let merged = true
  while (merged) {
    merged = false
    outer: for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]
        const b = out[j]
        if ((a.mergeCooldown ?? 0) > 0 || (b.mergeCooldown ?? 0) > 0) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy)
        const threshold = (a.radius + b.radius) * MERGE_DIST
        if (dist < threshold) {
          const areaA = a.radius * a.radius
          const areaB = b.radius * b.radius
          const newR = Math.min(MAX_RADIUS, Math.sqrt(areaA + areaB))
          const wA = areaA / (areaA + areaB)
          const wB = areaB / (areaA + areaB)
          const mergedBlob: Blob = {
            id: freshBlobId(),
            x: a.x * wA + b.x * wB,
            y: a.y * wA + b.y * wB,
            vx: (a.vx + b.vx) * 0.5,
            vy: (a.vy + b.vy) * 0.5,
            radius: newR,
            heat: Math.max(a.heat, b.heat),
            textChunkIndex: a.textChunkIndex,
            mergeCooldown: 1.2,
            splitCooldown: 2,
          }
          out.splice(j, 1)
          out[i] = mergedBlob
          merged = true
          break outer
        }
      }
    }
  }
  return out
}

export function trySplitBlobs(blobs: Blob[], reducedMotion: boolean): Blob[] {
  if (reducedMotion) return blobs
  const out: Blob[] = []
  for (const b of blobs) {
    if ((b.splitCooldown ?? 0) > 0) {
      out.push(b)
      continue
    }
    const shouldSplit =
      b.radius > SPLIT_RADIUS &&
      (b.heat > 0.82 || (b.radius > SPLIT_RADIUS + 8 && Math.random() < 0.002))

    if (!shouldSplit) {
      out.push(b)
      continue
    }

    const count = b.radius > 52 && Math.random() < 0.35 ? 3 : 2
    const childR = Math.max(MIN_RADIUS, b.radius * (count === 3 ? 0.42 : 0.48))
    const angles = count === 3 ? [-0.9, 0, 0.9] : [-0.55, 0.55]

    for (let k = 0; k < count; k++) {
      const ang = angles[k]
      out.push({
        id: freshBlobId(),
        x: b.x + Math.sin(ang) * b.radius * 0.35,
        y: b.y + Math.cos(ang) * b.radius * 0.2,
        vx: b.vx + (Math.random() - 0.5) * 0.6,
        vy: b.vy + (Math.random() - 0.5) * 0.4,
        radius: childR,
        heat: b.heat * 0.92,
        textChunkIndex: b.textChunkIndex,
        mergeCooldown: 1.5,
        splitCooldown: 2.5,
      })
    }
  }
  return out
}

export function tickBlobCooldowns(blobs: Blob[], dt: number): void {
  for (const b of blobs) {
    if (b.mergeCooldown && b.mergeCooldown > 0) b.mergeCooldown = Math.max(0, b.mergeCooldown - dt)
    if (b.splitCooldown && b.splitCooldown > 0) b.splitCooldown = Math.max(0, b.splitCooldown - dt)
  }
}
