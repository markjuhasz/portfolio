import type { Blob } from '../lava-lamp/scene'
import { textColumnRegion } from './layoutMeasure'

export type TextRegion = {
  x: number
  y: number
  width: number
  height: number
}

export type CursorState = {
  x: number
  y: number
  active: boolean
  inColumn: boolean
  vx: number
  vy: number
}

export type EditorialScene = {
  blobs: Blob[]
  cursor: CursorState
  scrollY: number
  viewWidth: number
  viewHeight: number
  docHeight: number
  textRegion: TextRegion
  lampFont: string
  lineHeight: number
  paused: boolean
}

const BLOB_COUNT = 5

export function textMargins(viewWidth: number): TextRegion {
  return textColumnRegion(viewWidth, 100)
}

export function createEditorialScene(
  viewWidth: number,
  viewHeight: number,
  docHeight: number,
  lampFont: string,
  lineHeight: number,
): EditorialScene {
  const region = textMargins(viewWidth)
  const blobs: Blob[] = []
  const midX = region.x + region.width * 0.5
  const bandTop = viewHeight * 0.3
  const bandH = viewHeight * 0.4

  for (let i = 0; i < BLOB_COUNT; i++) {
    blobs.push({
      id: `blob-${i}`,
      x: midX + (Math.random() - 0.5) * region.width * 0.55,
      y: bandTop + Math.random() * bandH,
      vx: (Math.random() - 0.5) * 0.04,
      vy: (Math.random() - 0.5) * 0.03,
      radius: 36 + Math.random() * 22,
      heat: 0.45 + Math.random() * 0.4,
      textChunkIndex: 0,
    })
  }

  return {
    blobs,
    cursor: { x: midX, y: viewHeight * 0.5, active: false, inColumn: false, vx: 0, vy: 0 },
    scrollY: 0,
    viewWidth,
    viewHeight,
    docHeight,
    textRegion: region,
    lampFont,
    lineHeight,
    paused: false,
  }
}

export function cursorInTextColumn(scene: EditorialScene, docX: number): boolean {
  const col = scene.textRegion
  return docX >= col.x && docX <= col.x + col.width
}
