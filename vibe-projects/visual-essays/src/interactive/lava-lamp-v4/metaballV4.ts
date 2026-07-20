import type { Blob } from '../lava-lamp/scene'
import { freshBlobId, tickBlobCooldowns, tryMergeBlobs } from '../lava-lamp/metaballs'
import { DEFAULT_CYCLE_SPEED_PX } from './blobMotion'

const SPLIT_RADIUS = 44
const MIN_RADIUS = 12
const MAX_RADIUS = 72
export const DOUBLE_CLICK_SPLIT_MIN = 42

export { tickBlobCooldowns, tryMergeBlobs }

export function trySplitBlobsV4(blobs: Blob[], reducedMotion: boolean): Blob[] {
  if (reducedMotion) return blobs
  const out: Blob[] = []
  for (const b of blobs) {
    if ((b.splitCooldown ?? 0) > 0) {
      out.push(b)
      continue
    }
    const shouldSplit =
      b.radius > SPLIT_RADIUS &&
      (b.heat > 0.74 || (b.radius > SPLIT_RADIUS + 4 && Math.random() < 0.007))

    if (!shouldSplit) {
      out.push(b)
      continue
    }

    const count = b.radius > 58 && Math.random() < 0.35 ? 3 : 2
    const childR = Math.max(MIN_RADIUS, b.radius * (count === 3 ? 0.4 : 0.46))
    const angles = count === 3 ? [-0.9, 0, 0.9] : [-0.55, 0.55]

    for (let k = 0; k < count; k++) {
      const ang = angles[k]
      const sideSign = k === 0 ? -1 : k === count - 1 ? 1 : 0
      out.push({
        id: freshBlobId(),
        x: b.x + Math.sin(ang) * b.radius * 0.24 + sideSign * b.radius * 0.06,
        y: b.y + Math.cos(ang) * b.radius * 0.12,
        vx: b.vx + Math.sin(ang) * 0.12 + sideSign * 0.06 + (Math.random() - 0.5) * 0.08,
        vy: b.vy + (Math.random() - 0.5) * 0.12,
        radius: childR,
        heat: b.heat * 0.88,
        textChunkIndex: b.textChunkIndex,
        mergeCooldown: 1.5,
        splitCooldown: 2.5,
        cycleKey: b.cycleKey,
        cycleLeg: b.cycleLeg,
        cycleTraveled: b.cycleTraveled,
        cycleSpeedBase: b.cycleSpeedBase ?? DEFAULT_CYCLE_SPEED_PX,
        cycleSpeedMul: b.cycleSpeedMul,
        cycleDriftSeed: b.cycleDriftSeed,
      })
    }
  }
  return out
}

export function capBlobCountV4(blobs: Blob[], max: number): Blob[] {
  let out = blobs
  while (out.length > max) {
    const smallest = out.reduce((a, bl) => (bl.radius < a.radius ? bl : a))
    out = out.filter((bl) => bl.id !== smallest.id)
  }
  return out
}

/** Double-click split — always into two children when large enough. */
export function splitBlobPair(blobs: Blob[], index: number): Blob[] {
  const b = blobs[index]
  if (!b || b.radius < DOUBLE_CLICK_SPLIT_MIN) return blobs

  const childR = Math.max(MIN_RADIUS, b.radius * 0.47)
  const left: Blob = {
    id: freshBlobId(),
    x: b.x - b.radius * 0.22,
    y: b.y + b.radius * 0.05,
    vx: b.vx - 0.05,
    vy: b.vy + (Math.random() - 0.5) * 0.08,
    radius: childR,
    heat: b.heat * 0.9,
    textChunkIndex: b.textChunkIndex,
    mergeCooldown: 1.8,
    splitCooldown: 2.5,
    cycleKey: b.cycleKey,
    cycleLeg: b.cycleLeg,
    cycleTraveled: b.cycleTraveled,
    cycleSpeedBase: b.cycleSpeedBase ?? DEFAULT_CYCLE_SPEED_PX,
    cycleSpeedMul: b.cycleSpeedMul,
    cycleDriftSeed: b.cycleDriftSeed,
  }
  const right: Blob = {
    id: freshBlobId(),
    x: b.x + b.radius * 0.22,
    y: b.y - b.radius * 0.05,
    vx: b.vx + 0.05,
    vy: b.vy + (Math.random() - 0.5) * 0.08,
    radius: childR,
    heat: b.heat * 0.9,
    textChunkIndex: b.textChunkIndex,
    mergeCooldown: 1.8,
    splitCooldown: 2.5,
    cycleKey: b.cycleKey,
    cycleLeg: b.cycleLeg,
    cycleTraveled: b.cycleTraveled,
    cycleSpeedBase: b.cycleSpeedBase ?? DEFAULT_CYCLE_SPEED_PX,
    cycleSpeedMul: b.cycleSpeedMul,
    cycleDriftSeed: b.cycleDriftSeed,
  }

  return [...blobs.slice(0, index), ...blobs.slice(index + 1), left, right]
}

export function mergeWithCapV4(blobs: Blob[]): Blob[] {
  const merged = tryMergeBlobs(blobs)
  return merged.map((b) =>
    b.radius > MAX_RADIUS ? { ...b, radius: MAX_RADIUS } : b,
  )
}
