import type { Blob } from '../lava-lamp/scene'
import { blobWaxReach } from './blobRenderV4'
import type { EditorialScene } from './editorialScene'

export type CycleLeg = 'down' | 'up'

export const DEFAULT_CYCLE_SPEED_PX = 52

export function cycleStrokePx(top: number, bottom: number): number {
  return Math.max(80, bottom - top)
}

export function initCycleState(
  phase: number,
  top: number,
  bottom: number,
  speedBase = DEFAULT_CYCLE_SPEED_PX,
): Pick<Blob, 'cycleLeg' | 'cycleTraveled' | 'cycleSpeedBase' | 'cycleSpeedMul' | 'cycleDriftSeed'> {
  const stroke = cycleStrokePx(top, bottom)
  const leg: CycleLeg = phase < 0.5 ? 'down' : 'up'
  const traveled = phase < 0.5 ? phase * 2 * stroke : (phase - 0.5) * 2 * stroke
  return {
    cycleLeg: leg,
    cycleTraveled: traveled,
    cycleSpeedBase: speedBase,
    cycleSpeedMul: 0.72 + Math.random() * 0.28,
    cycleDriftSeed: Math.random() * Math.PI * 2,
  }
}

export function yForCycleState(top: number, bottom: number, leg: CycleLeg, traveled: number): number {
  const stroke = cycleStrokePx(top, bottom)
  const t = Math.max(0, Math.min(stroke, traveled))
  return leg === 'down' ? top + t : bottom - t
}

/** Recompute traveled from current y; leg and stroke distance stay the same. */
export function syncCycleTraveledFromY(blob: Blob, top: number, bottom: number): void {
  const stroke = cycleStrokePx(top, bottom)
  const leg = blob.cycleLeg ?? 'down'
  if (leg === 'down') {
    blob.cycleTraveled = Math.max(0, Math.min(stroke, blob.y - top))
  } else {
    blob.cycleTraveled = Math.max(0, Math.min(stroke, bottom - blob.y))
  }
}

export function refreshBlobPositionAfterDrag(blob: Blob, scene: EditorialScene): void {
  if (!blob.cycleLeg) return
  const reach = blobWaxReach(blob.radius)
  const top = scene.scrollY + 28 + reach * 0.1
  const bottom = scene.scrollY + scene.viewHeight - 24 - reach * 0.1
  syncCycleTraveledFromY(blob, top, Math.max(top + 80, bottom))
}

function tickSpeedMul(blob: Blob, dt: number): void {
  if (Math.random() > 0.022 * dt * 60) return
  const mul = blob.cycleSpeedMul ?? 1
  blob.cycleSpeedMul = Math.max(0.3, mul * (0.84 + Math.random() * 0.1))
}

export function stepBlobCycle(
  blob: Blob,
  top: number,
  bottom: number,
  dt: number,
  scale: number,
  simTime: number,
  index: number,
): void {
  const stroke = cycleStrokePx(top, bottom)
  let leg: CycleLeg = blob.cycleLeg ?? 'down'
  let traveled = blob.cycleTraveled ?? 0
  const speedBase = blob.cycleSpeedBase ?? DEFAULT_CYCLE_SPEED_PX
  const mul = Math.min(1, blob.cycleSpeedMul ?? 1)

  tickSpeedMul(blob, dt)

  const step = speedBase * mul * dt * scale
  traveled += step

  while (traveled >= stroke) {
    traveled -= stroke
    leg = leg === 'down' ? 'up' : 'down'
  }

  blob.cycleLeg = leg
  blob.cycleTraveled = traveled
  blob.y = yForCycleState(top, bottom, leg, traveled)

  const seed = blob.cycleDriftSeed ?? index
  const drift = 0.0052
  blob.vx += Math.sin(simTime * 0.33 + seed) * drift * scale
  blob.vx += Math.cos(simTime * 0.19 + seed * 1.4) * drift * 0.55 * scale
  blob.vx *= 0.992
  blob.x += blob.vx * dt * 60 * scale

  blob.vy = (leg === 'down' ? 1 : -1) * speedBase * mul * 0.015
}
