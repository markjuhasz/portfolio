import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createEditorialScene,
  cursorInTextColumn,
  textMargins,
  type EditorialScene,
} from './editorialScene'
import { drawEditorialFrame } from './drawEditorial'
import { v2BodyFont, v2LineHeight } from './layoutMeasure'
import { measureDocumentHeight } from './measureDoc'
import { initV2Text, getPreparedV2 } from './pretextV2'
import { stepViewportPhysics } from './viewportPhysics'
import styles from './LavaLampV2Canvas.module.css'

type ColumnLayout = { x: number; width: number }

export function LavaLampV2Canvas() {
  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<EditorialScene | null>(null)
  const rafRef = useRef(0)
  const reducedMotionRef = useRef(false)
  const [docHeight, setDocHeight] = useState(8000)
  const [column, setColumn] = useState<ColumnLayout>({ x: 0, width: 0 })
  const [ready, setReady] = useState(false)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const scene = sceneRef.current
    if (!canvas || !scene) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const w = scene.viewWidth
    const h = scene.viewHeight
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    drawEditorialFrame(ctx, scene)
  }, [])

  const rebuild = useCallback(() => {
    const scrollEl = scrollRef.current
    const canvas = canvasRef.current
    if (!scrollEl || !canvas) return

    initV2Text()
    const viewWidth = scrollEl.clientWidth
    const viewHeight = scrollEl.clientHeight
    if (viewWidth < 1 || viewHeight < 1) return

    const region = textMargins(viewWidth)
    const lineHeight = v2LineHeight()
    const lampFont = v2BodyFont()
    const prepared = getPreparedV2()
    const docH = measureDocumentHeight(prepared, region, lineHeight)
    setDocHeight(docH)
    setColumn({ x: region.x, width: region.width })

    const scrollY = scrollEl.scrollTop
    const prev = sceneRef.current
    if (prev) {
      prev.viewWidth = viewWidth
      prev.viewHeight = viewHeight
      prev.docHeight = docH
      prev.textRegion = region
      prev.lampFont = lampFont
      prev.lineHeight = lineHeight
      prev.scrollY = scrollY
      draw()
      return
    }

    const scene = createEditorialScene(viewWidth, viewHeight, docH, lampFont, lineHeight)
    scene.scrollY = scrollY
    sceneRef.current = scene
    draw()
  }, [draw])

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = () => {
      reducedMotionRef.current = mq.matches
    }
    mq.addEventListener('change', onMq)
    return () => mq.removeEventListener('change', onMq)
  }, [])

  useEffect(() => {
    rebuild()
    setReady(true)
    const scrollEl = scrollRef.current
    if (!scrollEl) return

    const ro = new ResizeObserver(() => rebuild())
    ro.observe(scrollEl)

    const onScroll = () => {
      const scene = sceneRef.current
      if (scene) scene.scrollY = scrollEl.scrollTop
    }
    scrollEl.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      ro.disconnect()
      scrollEl.removeEventListener('scroll', onScroll)
    }
  }, [rebuild])

  useEffect(() => {
    if (!ready) return

    let last = performance.now()
    const loop = (now: number) => {
      const scene = sceneRef.current
      const scrollEl = scrollRef.current
      if (scene && scrollEl) {
        scene.scrollY = scrollEl.scrollTop
        const dt = Math.min((now - last) / 1000, 0.05)
        last = now
        stepViewportPhysics(scene, dt, reducedMotionRef.current)
        draw()
      }
      rafRef.current = requestAnimationFrame(loop)
    }

    if (reducedMotionRef.current) {
      draw()
    } else {
      rafRef.current = requestAnimationFrame(loop)
    }

    return () => cancelAnimationFrame(rafRef.current)
  }, [draw, ready])

  const updateCursor = (clientX: number, clientY: number, active: boolean) => {
    const scrollEl = scrollRef.current
    const scene = sceneRef.current
    if (!scrollEl || !scene) return

    const rect = scrollEl.getBoundingClientRect()
    const docX = clientX - rect.left
    const docY = clientY - rect.top + scrollEl.scrollTop

    const prevX = scene.cursor.x
    const prevY = scene.cursor.y
    scene.cursor.x = docX
    scene.cursor.y = docY
    scene.cursor.active = active
    scene.cursor.inColumn = active && cursorInTextColumn(scene, docX)

    if (active && scene.cursor.inColumn) {
      scene.cursor.vx = docX - prevX
      scene.cursor.vy = docY - prevY
    } else {
      scene.cursor.vx = 0
      scene.cursor.vy = 0
    }
  }

  const handlePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    updateCursor(e.clientX, e.clientY, e.type !== 'pointerleave')
  }

  const handleClick = () => {
    const scene = sceneRef.current
    if (scene) scene.paused = !scene.paused
  }

  return (
    <div ref={scrollRef} className={styles.scrollRoot}>
      <div className={styles.stage}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          aria-hidden
        />
        <div
          className={styles.interactionColumn}
          style={{ left: column.x, width: column.width }}
          aria-label="Essay column — move the cursor here to gently pull the orbs. Click to pause."
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerEnter={handlePointer}
          onPointerLeave={handlePointer}
          onClick={handleClick}
        />
      </div>
      <div className={styles.spacer} style={{ height: docHeight }} aria-hidden />
      <p className={styles.hint}>
        Scroll in the margins · Orbs respond inside the column · Click to pause
      </p>
    </div>
  )
}
