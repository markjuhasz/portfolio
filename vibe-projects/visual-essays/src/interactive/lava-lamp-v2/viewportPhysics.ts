import { tickBlobCooldowns, tryMergeBlobs, trySplitBlobs } from '../lava-lamp/metaballs'
import type { EditorialScene } from './editorialScene'

const DAMPING = 0.993
const BOUNCE = 0.35
const MAX_BLOBS = 14
const MIN_BLOBS = 4
const MAX_SPEED = 0.28
const CURSOR_ACCEL = 0.0014
const CURSOR_FLOW = 0.006
const DRIFT_AMP = 0.01
const VIEWPORT_MARGIN = 18

let simTime = 0

function clampSpeed(b: { vx: number; vy: number }): void {
  const speed = Math.hypot(b.vx, b.vy)
  if (speed > MAX_SPEED) {
    const s = MAX_SPEED / speed
    b.vx *= s
    b.vy *= s
  }
}

function constrainBlob(scene: EditorialScene, b: { x: number; y: number; radius: number; vx: number; vy: number }): void {
  const pad = b.radius + VIEWPORT_MARGIN
  const col = scene.textRegion
  const left = col.x + pad
  const right = col.x + col.width - pad
  const top = scene.scrollY + pad
  const bottom = scene.scrollY + scene.viewHeight - pad

  if (b.x < left) {
    b.x = left
    b.vx *= -BOUNCE
  } else if (b.x > right) {
    b.x = right
    b.vx *= -BOUNCE
  }

  if (b.y < top) {
    b.y = top
    b.vy *= -BOUNCE
  } else if (b.y > bottom) {
    b.y = bottom
    b.vy *= -BOUNCE
  }
}

export function stepViewportPhysics(scene: EditorialScene, dt: number, reducedMotion: boolean): void {
  if (scene.paused) return

  const scale = reducedMotion ? 0.12 : 1
  simTime += dt
  const { blobs, cursor } = scene

  tickBlobCooldowns(blobs, dt)

  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i]
    const phase = i * 1.9 + parseFloat(b.id.replace(/\D/g, '') || '0') * 0.01

    if (!reducedMotion) {
      b.vx += Math.sin(simTime * 0.38 + phase) * DRIFT_AMP * scale
      b.vy += Math.cos(simTime * 0.31 + phase * 1.3) * DRIFT_AMP * scale
      b.vx += Math.sin(simTime * 0.12 + phase * 2.1) * DRIFT_AMP * 0.45 * scale
    }

    if (cursor.inColumn && !reducedMotion) {
      const dx = cursor.x - b.x
      const dy = cursor.y - b.y
      const dist = Math.hypot(dx, dy) || 1
      const pull = (CURSOR_ACCEL * scale) / (1 + dist * 0.022)
      b.vx += (dx / dist) * pull
      b.vy += (dy / dist) * pull
      b.vx += cursor.vx * CURSOR_FLOW * scale
      b.vy += cursor.vy * CURSOR_FLOW * scale
    }

    b.vx *= DAMPING
    b.vy *= DAMPING
    b.x += b.vx * dt * 60 * scale
    b.y += b.vy * dt * 60 * scale

    clampSpeed(b)
    constrainBlob(scene, b)
    clampSpeed(b)
  }

  for (let i = 0; i < blobs.length; i++) {
    for (let j = i + 1; j < blobs.length; j++) {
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

  if (scene.blobs.length < MIN_BLOBS) {
    const col = scene.textRegion
    scene.blobs.push({
      id: `blob-seed-${Date.now()}`,
      x: col.x + col.width * 0.5 + 20,
      y: scene.scrollY + scene.viewHeight * 0.5,
      vx: 0.02,
      vy: -0.015,
      radius: 36,
      heat: 0.55,
      textChunkIndex: 0,
    })
  }
}
