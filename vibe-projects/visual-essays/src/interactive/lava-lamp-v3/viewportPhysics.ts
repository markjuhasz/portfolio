import { tickBlobCooldowns, tryMergeBlobs, trySplitBlobs } from '../lava-lamp/metaballs'
import { blobHorizontalBounds, blobVisualRadius } from './blobVisualReach'
import type { EditorialScene } from './editorialScene'

const DAMPING = 0.993
const BOUNCE = 0.35
const MAX_BLOBS = 14
const MAX_SPEED = 0.38
const DRIFT_AMP_X = 0.011
const DRIFT_AMP_Y = 0.024
const CENTER_PULL = 0.0028
const SIDE_PULL = 0.0022
const VIEW_TOP_PAD = 56
const VIEW_BOTTOM_PAD = 40

let simTime = 0

function viewportVerticalBounds(scene: EditorialScene, reach: number): { top: number; bottom: number } {
  const top = scene.scrollY + VIEW_TOP_PAD + reach * 0.25
  const bottom = scene.scrollY + scene.viewHeight - VIEW_BOTTOM_PAD - reach * 0.25
  return { top, bottom: Math.max(top + 120, bottom) }
}

function clampSpeed(b: { vx: number; vy: number }): void {
  const speed = Math.hypot(b.vx, b.vy)
  if (speed > MAX_SPEED) {
    const s = MAX_SPEED / speed
    b.vx *= s
    b.vy *= s
  }
}

export function constrainBlob(
  scene: EditorialScene,
  b: { x: number; y: number; radius: number; vx: number; vy: number },
): void {
  const reach = blobVisualRadius(b.radius)
  const { top, bottom } = viewportVerticalBounds(scene, reach)

  if (b.y < top) {
    b.y = top
    b.vy *= -BOUNCE
  } else if (b.y > bottom) {
    b.y = bottom
    b.vy *= -BOUNCE
  }

  const { minX, maxX } = blobHorizontalBounds(scene.layout, scene.viewWidth, b.x, b.radius)
  if (b.x < minX) {
    b.x = minX
    b.vx = Math.min(0, b.vx) * -BOUNCE
  } else if (b.x > maxX) {
    b.x = maxX
    b.vx = Math.max(0, b.vx) * -BOUNCE
  }
}

export function stepViewportPhysics(scene: EditorialScene, dt: number, reducedMotion: boolean): void {
  if (scene.paused) return

  const scale = reducedMotion ? 0.12 : 1
  simTime += dt
  const draggedIndex = scene.drag?.blobIndex ?? -1

  tickBlobCooldowns(scene.blobs, dt)

  for (let i = 0; i < scene.blobs.length; i++) {
    const b = scene.blobs[i]
    if (i === draggedIndex || b.paused) continue

    const phase = i * 1.9 + parseFloat(b.id.replace(/\D/g, '') || '0') * 0.01

    if (!reducedMotion) {
      b.vx += Math.sin(simTime * 0.34 + phase * 1.1) * DRIFT_AMP_X * scale
      b.vx += Math.cos(simTime * 0.22 + phase * 2.3) * DRIFT_AMP_X * 0.5 * scale
      b.vy += Math.sin(simTime * 0.4 + phase) * DRIFT_AMP_Y * scale
      b.vy += Math.cos(simTime * 0.28 + phase * 1.7) * DRIFT_AMP_Y * 0.85 * scale

      const { innerReadLeft, innerReadRight, textRegion, leftLane, rightLane } = scene.layout
      const colMid = textRegion.x + textRegion.width * 0.5
      const laneCycle = Math.sin(simTime * 0.11 + phase * 0.65)
      const reach = blobVisualRadius(b.radius)

      const { minX, maxX } = blobHorizontalBounds(scene.layout, scene.viewWidth, b.x, b.radius)
      const gutterMid =
        b.x < colMid
          ? textRegion.x + (innerReadLeft - textRegion.x) * 0.5
          : innerReadRight + (textRegion.x + textRegion.width - innerReadRight) * 0.5

      if (b.x < colMid) {
        const inwardTarget = maxX * 0.55 + gutterMid * 0.45
        const outwardTarget =
          leftLane.width > 48 ? leftLane.x + leftLane.width * 0.55 : minX + reach * 0.35
        if (laneCycle > 0) {
          b.vx += (inwardTarget - b.x) * CENTER_PULL * scale * laneCycle
        } else {
          b.vx += (outwardTarget - b.x) * SIDE_PULL * scale * -laneCycle
        }
      } else {
        const inwardTarget = minX * 0.55 + gutterMid * 0.45
        const outwardTarget =
          rightLane.width > 48
            ? rightLane.x + rightLane.width * 0.45
            : maxX - reach * 0.35
        if (laneCycle > 0) {
          b.vx += (inwardTarget - b.x) * CENTER_PULL * scale * laneCycle
        } else {
          b.vx += (outwardTarget - b.x) * SIDE_PULL * scale * -laneCycle
        }
      }
    }

    b.vx *= DAMPING
    b.vy *= DAMPING
    b.x += b.vx * dt * 60 * scale
    b.y += b.vy * dt * 60 * scale

    clampSpeed(b)
    constrainBlob(scene, b)
    clampSpeed(b)
  }

  const { blobs } = scene
  for (let i = 0; i < blobs.length; i++) {
    for (let j = i + 1; j < blobs.length; j++) {
      const a = blobs[i]
      const b = blobs[j]
      if (i === draggedIndex || j === draggedIndex) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy) || 0.001
      const minDist = (a.radius + b.radius) * 0.9
      if (dist < minDist) {
        const overlap = (minDist - dist) * 0.5
        const nx = dx / dist
        const ny = dy / dist
        a.x -= nx * overlap
        a.y -= ny * overlap
        b.x += nx * overlap
        b.y += ny * overlap
        a.vx -= nx * 0.012
        a.vy -= ny * 0.012
        b.vx += nx * 0.012
        b.vy += ny * 0.012
        clampSpeed(a)
        clampSpeed(b)
        constrainBlob(scene, a)
        constrainBlob(scene, b)
      }
    }
  }

  if (!reducedMotion && blobs.length >= 2) {
    const merged = tryMergeBlobs(blobs)
    if (merged.length !== blobs.length) {
      scene.blobs = merged
    }
  }

  if (!reducedMotion && scene.blobs.length < MAX_BLOBS) {
    scene.blobs = trySplitBlobs(scene.blobs, reducedMotion)
  }

  while (scene.blobs.length > MAX_BLOBS) {
    const smallest = scene.blobs.reduce((a, bl) => (bl.radius < a.radius ? bl : a))
    scene.blobs = scene.blobs.filter((bl) => bl.id !== smallest.id)
  }
}
