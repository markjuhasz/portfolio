import type { TextRegion } from './editorialScene'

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

export function textColumnRegion(viewWidth: number, top = 100): TextRegion {
  const width = measureColumnWidth(viewWidth)
  const x = (viewWidth - width) / 2
  return { x, y: top, width, height: 1_000_000 }
}

export function v2BodyFont(): string {
  if (typeof document === 'undefined') {
    return '1.05rem Newsreader, Georgia, serif'
  }
  const root = rootFontPx()
  const family = getComputedStyle(document.body).fontFamily
  return `${1.05 * root}px ${family}`
}

export function v2LineHeight(): number {
  return rootFontPx() * 1.05 * 1.55
}
