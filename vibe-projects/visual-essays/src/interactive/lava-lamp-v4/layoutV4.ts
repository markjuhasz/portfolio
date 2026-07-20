import type { TextRegion } from './editorialScene'
import { blobWaxReach } from './blobRenderV4'
import { getV4Masthead, mastheadContentTop } from './mastheadV4'

const MEASURE_REM = 42
const COLUMN_PAD = 16

function rootFontPx(): number {
  if (typeof document === 'undefined') return 18
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 18
}

export function measureColumnWidth(viewWidth: number): number {
  const measurePx = MEASURE_REM * rootFontPx()
  return Math.min(measurePx, Math.max(280, viewWidth - COLUMN_PAD * 2))
}

export function textColumnRegion(viewWidth: number, top?: number): TextRegion {
  if (top === undefined) top = mastheadContentTop(getV4Masthead())
  const width = measureColumnWidth(viewWidth)
  const x = (viewWidth - width) / 2
  return { x, y: top, width, height: 1_000_000 }
}

export type V4Layout = {
  textRegion: TextRegion
  leftLane: { x: number; width: number }
  rightLane: { x: number; width: number }
}

export function computeV4Layout(viewWidth: number, top?: number): V4Layout {
  const textRegion = textColumnRegion(viewWidth, top)
  return {
    textRegion,
    leftLane: { x: 0, width: textRegion.x },
    rightLane: {
      x: textRegion.x + textRegion.width,
      width: Math.max(0, viewWidth - textRegion.x - textRegion.width),
    },
  }
}

/** Extra space beyond the text column where blob centers may travel. */
const BLOB_ZONE_SIDE_PAD = 96

/** Narrower than the page, a bit wider than the prose column. */
export function blobPlayBounds(
  layout: V4Layout,
  radius: number,
): { minX: number; maxX: number } {
  const reach = blobWaxReach(radius)
  const { textRegion } = layout
  const zoneLeft = textRegion.x - BLOB_ZONE_SIDE_PAD
  const zoneRight = textRegion.x + textRegion.width + BLOB_ZONE_SIDE_PAD
  const inset = reach * 0.12
  return {
    minX: zoneLeft + inset,
    maxX: zoneRight - inset,
  }
}

export function v4BodyFont(): string {
  const root = rootFontPx()
  return `${0.8 * root}px "IBM Plex Mono", Consolas, monospace`
}

export function v4LineHeight(): number {
  return rootFontPx() * 0.8 * 1.45
}
