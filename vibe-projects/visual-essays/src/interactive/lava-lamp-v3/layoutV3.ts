import type { TextRegion } from './editorialScene'

const MEASURE_REM = 42
const COLUMN_PAD = 16
/** Narrow strips at the text edge where glow may push lines. */
export const GUTTER_WIDTH = 48

function rootFontPx(): number {
  if (typeof document === 'undefined') return 18
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 18
}

export function measureColumnWidth(viewWidth: number): number {
  const measurePx = MEASURE_REM * rootFontPx()
  return Math.min(measurePx, Math.max(280, viewWidth - COLUMN_PAD * 2))
}

export function textColumnRegion(viewWidth: number, top = 100): TextRegion {
  const width = measureColumnWidth(viewWidth)
  const x = (viewWidth - width) / 2
  return { x, y: top, width, height: 1_000_000 }
}

export type V3Layout = {
  textRegion: TextRegion
  gutterWidth: number
  innerReadLeft: number
  innerReadRight: number
  leftLane: { x: number; width: number }
  rightLane: { x: number; width: number }
}

export function computeV3Layout(viewWidth: number, top = 100): V3Layout {
  const textRegion = textColumnRegion(viewWidth, top)
  const g = GUTTER_WIDTH
  const innerReadLeft = textRegion.x + g
  const innerReadRight = textRegion.x + textRegion.width - g
  return {
    textRegion,
    gutterWidth: g,
    innerReadLeft,
    innerReadRight,
    leftLane: { x: 0, width: textRegion.x },
    rightLane: {
      x: textRegion.x + textRegion.width,
      width: Math.max(0, viewWidth - textRegion.x - textRegion.width),
    },
  }
}

/** Matches v1 structuredText (mono, pre-wrap) without the container chrome. */
export function v3BodyFont(): string {
  const root = rootFontPx()
  return `${0.8 * root}px "IBM Plex Mono", Consolas, monospace`
}

export function v3LineHeight(): number {
  return rootFontPx() * 0.8 * 1.45
}
