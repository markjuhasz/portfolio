import {
  capBlobCountV4,
  mergeWithCapV4,
  tickBlobCooldowns,
  trySplitBlobsV4,
} from './metaballV4'
import { blobWaxReach } from './blobRenderV4'
import { blobPlayBounds } from './layoutV4'
import type { Blob } from '../lava-lamp/scene'
import type { EditorialScene } from './editorialScene'
import {
  initCycleState,
  refreshBlobPositionAfterDrag,
  stepBlobCycle,
  syncCycleTraveledFromY,
} from './blobMotion'

const BOUNCE = 0.35
const MAX_BLOBS = 14
const VIEW_TOP_PAD = 28
const VIEW_BOTTOM_PAD = 24
const SCROLL_EDGE_BOUNCE = 0.13

let simTime = 0

function scrollBounceStrength(scrollDelta: number): number {
  return Math.min(1, Math.abs(scrollDelta) / 28)
}

function viewportVerticalBounds(scene: EditorialScene, reach: number): { top: number; bottom: number } {
  const top = scene.scrollY + VIEW_TOP_PAD + reach * 0.1
  const bottom = scene.scrollY + scene.viewHeight - VIEW_BOTTOM_PAD - reach * 0.1
  return { top, bottom: Math.max(top + 80, bottom) }
}

export function constrainBlob(scene: EditorialScene, b: Blob): void {
  const reach = blobWaxReach(b.radius)
  const { top, bottom } = viewportVerticalBounds(scene, reach)
  const sd = scene.scrollDelta
  const scrollPush = scrollBounceStrength(sd)

  if (b.y < top) {
    b.y = top
    if (sd > 0.5) {
      b.vy = Math.max(b.vy * 0.4, SCROLL_EDGE_BOUNCE * scrollPush)
    } else if (sd < -0.5) {
      b.vy = Math.min(b.vy * 0.4, -SCROLL_EDGE_BOUNCE * scrollPush)
    } else {
      b.vy *= -BOUNCE
    }
    if (b.cycleLeg) syncCycleTraveledFromY(b, top, bottom)
  } else if (b.y > bottom) {
    b.y = bottom
    if (sd < -0.5) {
      b.vy = Math.min(b.vy * 0.4, -SCROLL_EDGE_BOUNCE * scrollPush)
    } else if (sd > 0.5) {
      b.vy = Math.max(b.vy * 0.4, SCROLL_EDGE_BOUNCE * scrollPush)
    } else {
      b.vy *= -BOUNCE
    }
    if (b.cycleLeg) syncCycleTraveledFromY(b, top, bottom)
  }

  const { minX, maxX } = blobPlayBounds(scene.layout, b.radius)
  if (b.x < minX) {
    b.x = minX
    b.vx = Math.min(0, b.vx) * -BOUNCE
  } else if (b.x > maxX) {
    b.x = maxX
    b.vx = Math.max(0, b.vx) * -BOUNCE
  }
}

export { refreshBlobPositionAfterDrag }

export function syncScrollDelta(scene: EditorialScene, scrollY: number): void {
  const delta = scrollY - scene.scrollY
  scene.scrollDelta = delta
  scene.scrollY = scrollY
  if (delta === 0) return
  for (const b of scene.blobs) {
    b.y -= delta
    constrainBlob(scene, b)
  }
}

function ensureCycleState(blob: Blob, top: number, bottom: number): void {
  if (blob.cycleLeg) return
  const phase = blob.cyclePhase ?? 0
  Object.assign(blob, initCycleState(phase, top, bottom, (blob.cycleSpeed ?? 0.008) * 6000))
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

    const reach = blobWaxReach(b.radius)
    const { top, bottom } = viewportVerticalBounds(scene, reach)
    ensureCycleState(b, top, bottom)

    if (!reducedMotion) {
      stepBlobCycle(b, top, bottom, dt, scale, simTime, i)
      if (b.radius > 36) {
        b.heat = Math.min(1, b.heat + dt * 0.018 * scale)
      }
    }

    constrainBlob(scene, b)
  }

  const { blobs } = scene
  for (let i = 0; i < blobs.length; i++) {
    for (let j = i + 1; j < blobs.length; j++) {
      if (i === draggedIndex || j === draggedIndex) continue
      const a = blobs[i]
      const b = blobs[j]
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
        const aReach = blobWaxReach(a.radius)
        const bReach = blobWaxReach(b.radius)
        const aBounds = viewportVerticalBounds(scene, aReach)
        const bBounds = viewportVerticalBounds(scene, bReach)
        if (a.cycleLeg) syncCycleTraveledFromY(a, aBounds.top, aBounds.bottom)
        if (b.cycleLeg) syncCycleTraveledFromY(b, bBounds.top, bBounds.bottom)
      }
    }
  }

  if (!reducedMotion && blobs.length >= 2) {
    scene.blobs = mergeWithCapV4(blobs)
  }

  if (!reducedMotion && scene.blobs.length < MAX_BLOBS) {
    scene.blobs = trySplitBlobsV4(scene.blobs, reducedMotion)
  }

  scene.blobs = capBlobCountV4(scene.blobs, MAX_BLOBS)

  scene.scrollDelta = 0
}
