import type { Blob } from '../lava-lamp/scene'
import { blobHorizontalBounds } from './blobVisualReach'
import { computeV3Layout, type V3Layout } from './layoutV3'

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
  viewWidth: number
  viewHeight: number
  docHeight: number
  layout: V3Layout
  lampFont: string
  lineHeight: number
  paused: boolean
}

function spawnBlob(
  id: string,
  x: number,
  y: number,
  radius: number,
): Blob {
  return {
    id,
    x,
    y,
    vx: (Math.random() - 0.5) * 0.04,
    vy: (Math.random() - 0.5) * 0.04,
    radius,
    heat: 0.45 + Math.random() * 0.4,
    textChunkIndex: 0,
  }
}

export function createEditorialScene(
  viewWidth: number,
  viewHeight: number,
  docHeight: number,
  lampFont: string,
  lineHeight: number,
): EditorialScene {
  const layout = computeV3Layout(viewWidth, 100)
  const { innerReadLeft, innerReadRight, leftLane, rightLane } = layout
  const blobs: Blob[] = []

  const yMin = viewHeight * 0.18
  const yMax = viewHeight * 0.82

  for (let i = 0; i < 3; i++) {
    const t = leftLane.width > 60 ? 0.25 + (i / 2) * 0.5 : 0.5
    const radius = 30 + Math.random() * 18
    const xGuess =
      leftLane.width > 60
        ? leftLane.x + leftLane.width * t
        : innerReadLeft - 42 - i * 16
    const { maxX } = blobHorizontalBounds(layout, viewWidth, xGuess, radius)
    const x = Math.min(xGuess, maxX)
    blobs.push(spawnBlob(`blob-L${i}`, x, yMin + Math.random() * (yMax - yMin), radius))
  }

  for (let i = 0; i < 3; i++) {
    const t = rightLane.width > 60 ? 0.25 + (i / 2) * 0.5 : 0.5
    const radius = 32 + Math.random() * 20
    const xGuess =
      rightLane.width > 60
        ? rightLane.x + rightLane.width * t
        : innerReadRight + 42 + i * 16
    const { minX } = blobHorizontalBounds(layout, viewWidth, xGuess, radius)
    const x = Math.max(xGuess, minX)
    blobs.push(spawnBlob(`blob-R${i}`, x, yMin + Math.random() * (yMax - yMin), radius))
  }

  return {
    blobs,
    drag: null,
    scrollY: 0,
    viewWidth,
    viewHeight,
    docHeight,
    layout,
    lampFont,
    lineHeight,
    paused: false,
  }
}
