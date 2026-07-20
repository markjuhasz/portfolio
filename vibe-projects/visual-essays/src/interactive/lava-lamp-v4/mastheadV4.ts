import { lavaLampMeta } from '@data/essays/lava-lamp/meta'
import type { PositionedLine } from '../lava-lamp/editorialReflow'
import { measureColumnWidth } from './layoutV4'

const TEXT_INSET = 8

export type V4Masthead = { title: string; author?: string }

export type MastheadDrawLine = {
  line: PositionedLine
  font: string
  lineHeight: number
  light: string
}

export function getV4Masthead(): V4Masthead {
  return { title: lavaLampMeta.title, author: lavaLampMeta.author }
}

function rootFontPx(): number {
  if (typeof document === 'undefined') return 18
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 18
}

export function v4TitleFont(): string {
  const root = rootFontPx()
  return `600 ${1.75 * root}px Newsreader, Georgia, serif`
}

export function v4BylineFont(): string {
  const root = rootFontPx()
  return `${0.72 * root}px "IBM Plex Mono", Consolas, monospace`
}

/** Document Y where essay body begins (below title + author). */
export function mastheadContentTop(masthead: V4Masthead): number {
  const root = rootFontPx()
  const padTop = root * 3.5
  const titleLine = 1.75 * root * 1.15
  const gapAfterTitle = root * 0.25
  let y = padTop + titleLine + gapAfterTitle
  if (masthead.author) {
    y += 0.72 * root * 1.5 + root * 5
  } else {
    y += root * 1.5
  }
  return Math.round(y)
}

const TITLE_LIGHT = 'rgba(232, 230, 227, 0.95)'
const BYLINE_LIGHT = 'rgba(212, 184, 240, 0.55)'

export function layoutMastheadLines(
  viewWidth: number,
  masthead: V4Masthead,
): MastheadDrawLine[] {
  const root = rootFontPx()
  const colW = measureColumnWidth(viewWidth)
  const x = (viewWidth - colW) / 2 + TEXT_INSET
  const padTop = root * 3.5
  const titleSize = 1.75 * root
  const titleLineH = titleSize * 1.15
  const bylineSize = 0.72 * root
  const bylineLineH = bylineSize * 1.5

  const lines: MastheadDrawLine[] = []
  let y = padTop + titleLineH * 0.82

  lines.push({
    line: { x, y, text: masthead.title, width: colW - TEXT_INSET * 2 },
    font: v4TitleFont(),
    lineHeight: titleLineH,
    light: TITLE_LIGHT,
  })

  if (masthead.author) {
    y += titleLineH * 0.35 + bylineLineH * 0.82
    lines.push({
      line: {
        x,
        y,
        text: masthead.author.toUpperCase(),
        width: colW - TEXT_INSET * 2,
      },
      font: v4BylineFont(),
      lineHeight: bylineLineH,
      light: BYLINE_LIGHT,
    })
  }

  return lines
}
