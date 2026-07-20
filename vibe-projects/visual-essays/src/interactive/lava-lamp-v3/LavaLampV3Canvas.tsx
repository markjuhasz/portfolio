import { useCallback, useEffect, useRef, useState } from 'react'
import { hitTestBlob } from './blobDrag'
import { createEditorialScene, type EditorialScene } from './editorialScene'
import { drawEditorialFrame } from './drawEditorial'
import { computeV3Layout, v3BodyFont, v3LineHeight } from './layoutV3'
import { measureDocumentHeight } from './measureDoc'
import { initV3Text, getPreparedV3 } from './pretextV3'
import { constrainBlob, stepViewportPhysics } from './viewportPhysics'
import styles from './LavaLampV3Canvas.module.css'

export function LavaLampV3Canvas() {
  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<EditorialScene | null>(null)
  const rafRef = useRef(0)
  const reducedMotionRef = useRef(false)
  const [docHeight, setDocHeight] = useState(8000)
  const [cursorStyle, setCursorStyle] = useState('')
  const [ready, setReady] = useState(false)

  const pointerDoc = (clientX: number, clientY: number) => {
    const scrollEl = scrollRef.current
    if (!scrollEl) return { x: 0, y: 0 }
    const rect = scrollEl.getBoundingClientRect()
    return {
      x: clientX - rect.left,
      y: clientY - rect.top + scrollEl.scrollTop,
    }
  }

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

    initV3Text()
    const viewWidth = scrollEl.clientWidth
    const viewHeight = scrollEl.clientHeight
    if (viewWidth < 1 || viewHeight < 1) return

    const layout = computeV3Layout(viewWidth)
    const lineHeight = v3LineHeight()
    const lampFont = v3BodyFont()
    const prepared = getPreparedV3()
    const docH = measureDocumentHeight(prepared, layout.textRegion, lineHeight)
    setDocHeight(docH)

    const scrollY = scrollEl.scrollTop
    const prev = sceneRef.current
    if (prev) {
      prev.viewWidth = viewWidth
      prev.viewHeight = viewHeight
      prev.docHeight = docH
      prev.layout = layout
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current
    const scrollEl = scrollRef.current
    if (!scene || !scrollEl) return

    const { x, y } = pointerDoc(e.clientX, e.clientY)
    const hit = hitTestBlob(scene.blobs, x, y)
    if (hit >= 0) {
      const orb = scene.blobs[hit]!
      scene.drag = {
        blobIndex: hit,
        startPointerX: x,
        startPointerY: y,
        startOrbX: orb.x,
        startOrbY: orb.y,
      }
      scrollEl.setPointerCapture(e.pointerId)
      setCursorStyle('grabbing')
      e.preventDefault()
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current
    if (!scene) return

    const { x, y } = pointerDoc(e.clientX, e.clientY)

    if (scene.drag !== null) {
      const d = scene.drag
      const orb = scene.blobs[d.blobIndex]
      if (orb) {
        orb.x = d.startOrbX + (x - d.startPointerX)
        orb.y = d.startOrbY + (y - d.startPointerY)
        orb.vx = 0
        orb.vy = 0
        constrainBlob(scene, orb)
      }
      return
    }

    const hit = hitTestBlob(scene.blobs, x, y)
    setCursorStyle(hit >= 0 ? 'grab' : '')
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current
    const scrollEl = scrollRef.current
    if (!scene) return

    const { x, y } = pointerDoc(e.clientX, e.clientY)

    if (scene.drag !== null) {
      const d = scene.drag
      const orb = scene.blobs[d.blobIndex]
      if (orb) {
        const dx = x - d.startPointerX
        const dy = y - d.startPointerY
        if (dx * dx + dy * dy < 36) {
          orb.paused = !orb.paused
        } else {
          orb.x = d.startOrbX + dx
          orb.y = d.startOrbY + dy
        }
      }
      scene.drag = null
      if (scrollEl?.hasPointerCapture(e.pointerId)) {
        scrollEl.releasePointerCapture(e.pointerId)
      }
    }

    const hit = hitTestBlob(scene.blobs, x, y)
    setCursorStyle(hit >= 0 ? 'grab' : '')
  }

  const handleWheel = (e: React.WheelEvent) => {
    const scrollEl = scrollRef.current
    if (!scrollEl) return
    scrollEl.scrollTop += e.deltaY
  }

  return (
    <div
      ref={scrollRef}
      className={styles.scrollRoot}
      style={{ cursor: cursorStyle || undefined }}
      aria-label="Drag orbs to move them — click without dragging to pause one. Scroll to read."
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} aria-hidden />
      </div>
      <div className={styles.spacer} style={{ height: docHeight }} aria-hidden />
      <p className={styles.hint}>
        Drag the orbs · Click to pause · Scroll to read · Text nudges in the side gutters
      </p>
    </div>
  )
}
