import { useCallback, useEffect, useRef, useState } from 'react'
import type { InteractiveModuleProps } from '@/interactive/registry'
import { fitGlassInContainer } from './lampFit'
import { createInitialScene, repositionBlobsToBounds, type LavaScene } from './scene'
import { stepPhysics } from './physics'
import { drawVisualLamp } from './VisualLampRenderer'
import { drawTextLamp } from './TextLampRenderer'
import { initLampText, getPreparedFull } from './pretextLamp'
import { resolveTypography } from './textLayout'
import styles from './LavaLampModule.module.css'

const BLOB_COUNT = 5

function readBlockRange(section: InteractiveModuleProps['section']): [number, number] {
  const start = section.config?.textBlockStart
  const end = section.config?.textBlockEnd
  return [
    typeof start === 'number' ? start : 7,
    typeof end === 'number' ? end : 21,
  ]
}

function buildScene(
  canvas: HTMLCanvasElement,
  containerWidth: number,
  containerHeight: number,
): LavaScene {
  const w = Math.max(280, containerWidth)
  const h = Math.max(400, containerHeight)
  const glass = fitGlassInContainer(w, h)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2d context required')

  const typography = resolveTypography(getPreparedFull(), glass)
  const scene = createInitialScene(w, h, glass, BLOB_COUNT)
  scene.lampFont = typography.font
  scene.lineHeight = typography.lineHeight
  repositionBlobsToBounds(scene)
  return scene
}

export function LavaLampModule({ section, mode, onModeChange }: InteractiveModuleProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<LavaScene | null>(null)
  const rafRef = useRef<number>(0)
  const reducedMotionRef = useRef(false)
  const [ready, setReady] = useState(false)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const scene = sceneRef.current
    if (!canvas || !scene) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const w = scene.canvasWidth
    const h = scene.canvasHeight
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    if (mode === 'text') {
      drawTextLamp(ctx, scene, w, h)
    } else {
      drawVisualLamp(ctx, scene, w, h)
    }
  }, [mode])

  const rebuild = useCallback(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const rect = wrap.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return
    sceneRef.current = buildScene(canvas, rect.width, rect.height)
    draw()
  }, [draw, section])

  useEffect(() => {
    const [start, end] = readBlockRange(section)
    initLampText(start, end)
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = () => {
      reducedMotionRef.current = mq.matches
    }
    mq.addEventListener('change', onMq)
    return () => mq.removeEventListener('change', onMq)
  }, [section])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return

    rebuild()
    setReady(true)

    const ro = new ResizeObserver(() => rebuild())
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [rebuild, section])

  useEffect(() => {
    if (!ready) return

    let last = performance.now()
    const loop = (now: number) => {
      const scene = sceneRef.current
      if (scene) {
        const dt = Math.min((now - last) / 1000, 0.05)
        last = now
        stepPhysics(scene, dt, reducedMotionRef.current)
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
  }, [draw, mode, ready])

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const scene = sceneRef.current
    if (!canvas || !scene) return
    const rect = canvas.getBoundingClientRect()
    const scaleX = scene.canvasWidth / rect.width
    const scaleY = scene.canvasHeight / rect.height
    scene.cursor.x = (e.clientX - rect.left) * scaleX
    scene.cursor.y = (e.clientY - rect.top) * scaleY
    scene.cursor.active = e.type !== 'pointerleave'
  }

  void onModeChange

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        aria-label="Lava lamp interactive — visual wax or text-filled vessel. Switch modes above."
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerEnter={handlePointer}
        onPointerLeave={handlePointer}
      />
    </div>
  )
}
