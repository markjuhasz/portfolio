import {
  LAST_LINES_BASE_DELAY_MS,
  LAST_LINES_PAIR_INTERVAL_MS,
  LAST_LINES_PAIR_RANDOM_MS,
  TRIGGER_START_DELAY_MS,
} from './constants'

const LINE_Y_THRESHOLD_PX = 10

type SpanEntry = { id: string; top: number }

function clusterIntoLines(entries: SpanEntry[]): string[][] {
  if (entries.length === 0) return []

  const sorted = [...entries].sort((a, b) => a.top - b.top)
  const lines: string[][] = []
  let current: string[] = [sorted[0].id]
  let anchorTop = sorted[0].top

  for (let i = 1; i < sorted.length; i++) {
    const e = sorted[i]
    if (Math.abs(e.top - anchorTop) <= LINE_Y_THRESHOLD_PX) {
      current.push(e.id)
    } else {
      lines.push(current)
      current = [e.id]
      anchorTop = e.top
    }
  }
  lines.push(current)
  return lines
}

/** Group rendered last-line letters by visual row; fade every 2 lines, random within each pair. */
export function measureLastLineDelays(root: HTMLElement): Map<string, number> {
  const spans = root.querySelectorAll<HTMLElement>('[data-zone="lastLines"]')
  const entries: SpanEntry[] = []

  spans.forEach((el) => {
    const id = el.dataset.letterId
    if (!id) return
    entries.push({ id, top: el.getBoundingClientRect().top })
  })

  const lines = clusterIntoLines(entries)
  const delays = new Map<string, number>()
  const t0 = TRIGGER_START_DELAY_MS

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const pairIndex = Math.floor(lineIndex / 2)
    const pairBase = t0 + LAST_LINES_BASE_DELAY_MS + pairIndex * LAST_LINES_PAIR_INTERVAL_MS

    for (const id of lines[lineIndex]) {
      delays.set(id, pairBase + Math.random() * LAST_LINES_PAIR_RANDOM_MS)
    }
  }

  return delays
}

export function estimateLastLinesDuration(lineCount: number): number {
  const pairCount = Math.max(1, Math.ceil(lineCount / 2))
  return (
    TRIGGER_START_DELAY_MS +
    LAST_LINES_BASE_DELAY_MS +
    pairCount * LAST_LINES_PAIR_INTERVAL_MS +
    LAST_LINES_PAIR_RANDOM_MS +
    2_000
  )
}
