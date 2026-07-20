import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildParagraphs, letterId } from './buildLetters'
import {
  FADE_FLICKER_MS,
  LAST_LINES_BASE_DELAY_MS,
  LAST_LINES_DELAY_PENDING,
  LAST_LINES_PAIR_INTERVAL_MS,
  LAST_LINES_PAIR_RANDOM_MS,
  TRIGGER_START_DELAY_MS,
} from './constants'
import { measureLastLineDelays } from './measureLastLineDelays'
import styles from './BillionNamesReader.module.css'

type Props = {
  byline?: string
}

export function BillionNamesReader({ byline = 'Arthur C. Clarke' }: Props) {
  const paragraphs = useMemo(() => buildParagraphs(), [])
  const essayRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLParagraphElement>(null)
  const [started, setStarted] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [lastLineDelays, setLastLineDelays] = useState<Map<string, number>>(() => new Map())
  const startTimeRef = useRef<number | null>(null)
  const rafRef = useRef<number>(0)

  const remeasureLastLines = useCallback(() => {
    if (!essayRef.current) return
    setLastLineDelays(measureLastLineDelays(essayRef.current))
  }, [])

  useLayoutEffect(() => {
    remeasureLastLines()
    const onResize = () => remeasureLastLines()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [paragraphs, remeasureLastLines])

  const beginFade = useCallback(() => {
    setStarted((prev) => {
      if (prev) return prev
      startTimeRef.current = performance.now()
      return true
    })
  }, [])

  useEffect(() => {
    const el = triggerRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) beginFade()
        }
      },
      { root: null, rootMargin: '0px 0px -35% 0px', threshold: 0 },
    )

    observer.observe(el)

    return () => observer.disconnect()
  }, [beginFade])

  useEffect(() => {
    if (!started) return

    const tick = (now: number) => {
      const t0 = startTimeRef.current ?? now
      setElapsed(now - t0)
      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [started])

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    if (!started || !reducedMotion) return
    const pairCount = Math.max(1, Math.ceil(lastLineDelays.size / 40))
    const id = window.setTimeout(
      () =>
        setElapsed(
          TRIGGER_START_DELAY_MS +
            LAST_LINES_BASE_DELAY_MS +
            pairCount * LAST_LINES_PAIR_INTERVAL_MS +
            LAST_LINES_PAIR_RANDOM_MS +
            8_000,
        ),
      80,
    )
    return () => clearTimeout(id)
  }, [started, reducedMotion, lastLineDelays.size])

  return (
    <div className={styles.reader}>
      <p className={styles.byline}>{byline}</p>
      <div ref={essayRef} className={styles.essay}>
        {paragraphs.map((para) => (
          <p
            key={para.blockIndex}
            ref={para.hasTrigger ? triggerRef : undefined}
            className={
              para.isFinalOnly
                ? `${styles.paragraph} ${styles.finalParagraph}`
                : styles.paragraph
            }
          >
            {para.letters.map((letter, i) => {
              const id = letterId(para.blockIndex, i)
              const delay =
                letter.delay === LAST_LINES_DELAY_PENDING
                  ? (lastLineDelays.get(id) ?? Number.POSITIVE_INFINITY)
                  : letter.delay

              return (
                <LetterSpan
                  key={id}
                  letterId={id}
                  char={letter.char}
                  zone={letter.zone}
                  delay={delay}
                  isFinal={letter.zone === 'final'}
                  started={started}
                  elapsed={elapsed}
                />
              )
            })}
          </p>
        ))}
      </div>
    </div>
  )
}

function LetterSpan({
  letterId: id,
  char,
  zone,
  delay,
  isFinal,
  started,
  elapsed,
}: {
  letterId: string
  char: string
  zone: string
  delay: number
  isFinal: boolean
  started: boolean
  elapsed: number
}) {
  if (isFinal) {
    return <span className={styles.letterFinal}>{char}</span>
  }

  const fadeProgress = started ? elapsed - delay : -1
  const gone = fadeProgress >= FADE_FLICKER_MS
  const flicker = fadeProgress >= 0 && fadeProgress < FADE_FLICKER_MS

  const className = [
    styles.letter,
    flicker ? styles.letterFlicker : '',
    gone ? styles.letterGone : '',
  ]
    .filter(Boolean)
    .join(' ')

  const dataZone = zone === 'lastLines' ? 'lastLines' : undefined

  return (
    <span
      className={className}
      data-letter-id={id}
      data-zone={dataZone}
      aria-hidden={char === '\n'}
    >
      {char}
    </span>
  )
}
