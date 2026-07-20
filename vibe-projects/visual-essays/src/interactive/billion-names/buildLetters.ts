import { BILLION_BLOCKS } from '@data/essays/billion-names/blocks'
import {
  FADE_SPREAD_MS,
  FINAL_PHRASE,
  LAST_LINES_DELAY_PENDING,
  LAST_LINES_START_MARKER,
  TRIGGER_PHRASE,
  TRIGGER_START_DELAY_MS,
} from './constants'

export type LetterZone = 'final' | 'farAbove' | 'lastLines'

export type LetterSpec = {
  char: string
  delay: number
  zone: LetterZone
  blockIndex: number
}

export type ParagraphSpec = {
  blockIndex: number
  letters: LetterSpec[]
  hasTrigger: boolean
  isFinalOnly: boolean
}

function normalizeQuotes(text: string): string {
  return text.replace(/\u2019/g, "'").replace(/\u2018/g, "'").replace(/\u201c/g, '"').replace(/\u201d/g, '"')
}

function findPhrase(full: string, phrase: string): number {
  let at = full.indexOf(phrase)
  if (at >= 0) return at
  const alt = phrase.replace(/\u2019/g, "'").replace(/'/g, '\u2019')
  at = full.indexOf(alt)
  return at
}

function letterZone(
  pos: number,
  lastLinesStartAt: number,
  finalAt: number,
): LetterZone {
  if (pos >= finalAt) return 'final'
  if (pos >= lastLinesStartAt) return 'lastLines'
  return 'farAbove'
}

function delayForZone(zone: LetterZone): number {
  const t0 = TRIGGER_START_DELAY_MS
  if (zone === 'final') return Number.POSITIVE_INFINITY
  if (zone === 'lastLines') return LAST_LINES_DELAY_PENDING
  return t0 + 6_000 + Math.random() * FADE_SPREAD_MS * 0.85
}

export function buildParagraphs(): ParagraphSpec[] {
  const full = BILLION_BLOCKS.join('\n\n')
  const triggerAt = findPhrase(full, TRIGGER_PHRASE)
  const finalAt = findPhrase(full, FINAL_PHRASE)
  const lastLinesStartAt = findPhrase(full, LAST_LINES_START_MARKER)

  if (triggerAt < 0) {
    throw new Error('Trigger phrase not found in essay text')
  }
  if (finalAt < 0) {
    throw new Error('Final phrase not found in essay text')
  }
  if (lastLinesStartAt < 0) {
    throw new Error('Last-lines start marker not found in essay text')
  }

  const triggerBlockIndex = BILLION_BLOCKS.findIndex((b) => b.includes('Wonder if the computer'))
  if (triggerBlockIndex < 0) {
    throw new Error('Trigger paragraph not found')
  }

  let cursor = 0
  const paragraphs: ParagraphSpec[] = []

  for (let blockIndex = 0; blockIndex < BILLION_BLOCKS.length; blockIndex++) {
    const block = BILLION_BLOCKS[blockIndex]
    const letters: LetterSpec[] = []
    const hasTrigger = blockIndex === triggerBlockIndex
    const isFinalOnly = block.trim() === FINAL_PHRASE

    for (let i = 0; i < block.length; i++) {
      const char = block[i]
      const pos = cursor + i
      const zone = letterZone(pos, lastLinesStartAt, finalAt)
      const delay = delayForZone(zone)

      letters.push({ char, delay, zone, blockIndex })
    }

    cursor += block.length
    if (blockIndex < BILLION_BLOCKS.length - 1) {
      cursor += 2
    }

    paragraphs.push({ blockIndex, letters, hasTrigger, isFinalOnly })
  }

  return paragraphs
}

export function letterId(blockIndex: number, index: number): string {
  return `${blockIndex}-${index}`
}

/** Compare trigger in DOM — allow curly apostrophe in source. */
export function blockContainsTrigger(text: string): boolean {
  return normalizeQuotes(text).includes(normalizeQuotes(TRIGGER_PHRASE))
}
