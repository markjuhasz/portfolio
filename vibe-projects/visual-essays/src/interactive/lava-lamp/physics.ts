import { constrainToLamp } from './lampShape'
import { tickBlobCooldowns, tryMergeBlobs, trySplitBlobs } from './metaballs'
import type { LavaScene } from './scene'

const GRAVITY = -0.012
const DAMPING = 0.988
const BOUNCE = 0.5
const MAX_BLOBS = 14
const MIN_BLOBS = 4
const MAX_SPEED = 1.85
const CURSOR_LERP = 0.045
const AUTONOMOUS_AMP = 0.022

let simTime = 0

function clampSpeed(b: { vx: number; vy: number }): void {
  const speed = Math.hypot(b.vx, b.vy)
  if (speed > MAX_SPEED) {
    const s = MAX_SPEED / speed
    b.vx *= s
    b.vy *= s
  }
}

function constrainBlobToLamp(
  bounds: LavaScene['bounds'],
  b: { x: number; y: number; radius: number; vx: number; vy: number; heat: number },
): void {
  const pad = b.radius * 0.5
  const c = constrainToLamp(bounds, b.x, b.y, pad)
  if (c.x !== b.x) {
    b.x = c.x
    b.vx *= -BOUNCE
  }
  if (c.y !== b.y) {
    b.y = c.y
    b.vy *= -BOUNCE * (c.y > b.y ? 0.65 : 1)
    if (c.y > b.y) b.heat *= 0.98
  }
}

export function stepPhysics(scene: LavaScene, dt: number, reducedMotion: boolean): void {
  const { blobs, bounds, cursor } = scene
  const scale = reducedMotion ? 0.12 : 1
  simTime += dt

  tickBlobCooldowns(blobs, dt)

  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i]
    const phase = i * 1.7 + parseFloat(b.id.replace(/\D/g, '') || '0') * 0.01

    if (!reducedMotion) {
      b.heat += (Math.random() - 0.48) * 0.015
      b.heat = Math.max(0.2, Math.min(1, b.heat))
      b.vy +=
        Math.sin(simTime * 0.9 + phase) * AUTONOMOUS_AMP * scale +
        Math.sin(simTime * 0.35 + phase * 2) * AUTONOMOUS_AMP * 0.5 * scale
    }

    const buoyancy = (b.heat - 0.42) * 0.055 * scale
    b.vy += buoyancy + GRAVITY * scale

    if (cursor.active && !reducedMotion) {
      b.vx += (cursor.x - b.x) * CURSOR_LERP * scale
      b.vy += (cursor.y - b.y) * CURSOR_LERP * scale
      const dist = Math.hypot(cursor.x - b.x, cursor.y - b.y) || 1
      const influence = Math.max(0, 1 - dist / 160)
      if (influence > 0) b.heat += influence * 0.004
    }

    b.vx *= DAMPING
    b.vy *= DAMPING
    b.x += b.vx * dt * 60 * scale
    b.y += b.vy * dt * 60 * scale

    clampSpeed(b)
    constrainBlobToLamp(bounds, b)
    clampSpeed(b)
  }

  for (let i = 0; i < blobs.length; i++) {
    for (let j = i + 1; j < blobs.length; j++) {
      const a = blobs[i]
      const b = blobs[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy) || 0.001
      const minDist = (a.radius + b.radius) * 0.85
      if (dist < minDist) {
        const overlap = (minDist - dist) * 0.5
        const nx = dx / dist
        const ny = dy / dist
        a.x -= nx * overlap
        a.y -= ny * overlap
        b.x += nx * overlap
        b.y += ny * overlap
        a.vx -= nx * 0.04
        a.vy -= ny * 0.04
        b.vx += nx * 0.04
        b.vy += ny * 0.04
        clampSpeed(a)
        clampSpeed(b)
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
    const smallest = scene.blobs.reduce((a, b) => (a.radius < b.radius ? a : b))
    scene.blobs = scene.blobs.filter((bl) => bl.id !== smallest.id)
  }

  if (scene.blobs.length < MIN_BLOBS) {
    const ref = scene.blobs[0] ?? {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height * 0.55,
      radius: 20,
    }
    scene.blobs.push({
      id: `blob-seed-${Date.now()}`,
      x: ref.x + 24,
      y: ref.y - 16,
      vx: 0.08,
      vy: -0.06,
      radius: 16,
      heat: 0.55,
      textChunkIndex: 0,
    })
  }
}
