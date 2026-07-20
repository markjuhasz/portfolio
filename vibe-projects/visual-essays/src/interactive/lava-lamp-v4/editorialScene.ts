import type { Blob } from '../lava-lamp/scene'
import { blobPlayBounds, computeV4Layout, type V4Layout } from './layoutV4'
import { initCycleState, syncCycleTraveledFromY } from './blobMotion'
import { yFromCyclePhase } from './verticalCycle'

export type TextRegion = {
  x: number
  y: number
  width: number
  height: number
}

export type DragState = {
  blobIndex: number
  startPointerX: number
  startPointerY: number
  startOrbX: number
  startOrbY: number
}

export type EditorialScene = {
  blobs: Blob[]
  drag: DragState | null
  scrollY: number
  /** Document Y scroll delta since last physics step (px). */
  scrollDelta: number
  viewWidth: number
  viewHeight: number
  docHeight: number
  layout: V4Layout
  lampFont: string
  lineHeight: number
  paused: boolean
}

function spawnBlob(
  id: string,
  x: number,
  y: number,
  radius: number,
  opts?: {
    vx?: number
    vy?: number
    mergeCooldown?: number
    cycleKey?: string
    cyclePhase?: number
    cycleSpeedBase?: number
    laneTop?: number
    laneBottom?: number
  },
): Blob {
  const top = opts?.laneTop ?? 0
  const bottom = opts?.laneBottom ?? 800
  const phase = opts?.cyclePhase ?? 0
  const speedBase = opts?.cycleSpeedBase ?? 52
  const blob: Blob = {
    id,
    x,
    y,
    vx: opts?.vx ?? (Math.random() - 0.5) * 0.04,
    vy: 0,
    radius,
    heat: 0.45 + Math.random() * 0.4,
    textChunkIndex: 0,
    mergeCooldown: opts?.mergeCooldown,
    cycleKey: opts?.cycleKey,
  }
  if (opts?.cycleKey) {
    Object.assign(blob, initCycleState(phase, top, bottom, speedBase))
    syncCycleTraveledFromY(blob, top, bottom)
  }
  return blob
}

/** Tight offsets so metaball render reads as one mass while blobs stay separate. */
function spawnCluster(
  idPrefix: string,
  cx: number,
  cy: number,
  members: { dx: number; dy: number; radius: number }[],
  cycle: { key: string; phase: number; speedBase: number; laneTop: number; laneBottom: number },
): Blob[] {
  return members.map((m, i) =>
    spawnBlob(`${idPrefix}-${i}`, cx + m.dx, cy + m.dy, m.radius, {
      vx: (Math.random() - 0.5) * 0.02,
      mergeCooldown: 14,
      cycleKey: cycle.key,
      cyclePhase: cycle.phase,
      cycleSpeedBase: cycle.speedBase,
      laneTop: cycle.laneTop,
      laneBottom: cycle.laneBottom,
    }),
  )
}

export function createEditorialScene(
  viewWidth: number,
  viewHeight: number,
  docHeight: number,
  lampFont: string,
  lineHeight: number,
): EditorialScene {
  const layout = computeV4Layout(viewWidth)
  const blobs: Blob[] = []

  const clusterR = 46
  const { minX, maxX } = blobPlayBounds(layout, clusterR)
  const laneTop = viewHeight * 0.1
  const laneBottom = viewHeight * 0.9

  const leftCx = minX + (maxX - minX) * 0.28
  const rightCx = minX + (maxX - minX) * 0.72

  const triplePhase = 0
  const pairPhase = 0.5
  const soloPhase = 0.72

  blobs.push(
    ...spawnCluster(
      'blob-triple',
      rightCx,
      yFromCyclePhase(laneTop, laneBottom, triplePhase),
      [
        { dx: 0, dy: 0, radius: 38 },
        { dx: -30, dy: 18, radius: 34 },
        { dx: 28, dy: 20, radius: 34 },
      ],
      { key: 'lane-triple', phase: triplePhase, speedBase: 50, laneTop, laneBottom },
    ),
    ...spawnCluster(
      'blob-pair',
      leftCx,
      yFromCyclePhase(laneTop, laneBottom, pairPhase),
      [
        { dx: -22, dy: 0, radius: 42 },
        { dx: 24, dy: 8, radius: 40 },
      ],
      { key: 'lane-pair', phase: pairPhase, speedBase: 58, laneTop, laneBottom },
    ),
  )

  const soloR = 22
  const soloBounds = blobPlayBounds(layout, soloR)
  blobs.push(
    spawnBlob(
      'blob-solo',
      soloBounds.minX + (soloBounds.maxX - soloBounds.minX) * 0.52,
      yFromCyclePhase(laneTop, laneBottom, soloPhase),
      soloR,
      {
        vx: (Math.random() - 0.5) * 0.03,
        cycleKey: 'lane-solo',
        cyclePhase: soloPhase,
        cycleSpeedBase: 46,
        laneTop,
        laneBottom,
      },
    ),
  )

  return {
    blobs,
    drag: null,
    scrollY: 0,
    scrollDelta: 0,
    viewWidth,
    viewHeight,
    docHeight,
    layout,
    lampFont,
    lineHeight,
    paused: false,
  }
}
