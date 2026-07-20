import { LAMP_COLORS } from './colors'
import type { LampBounds } from './scene'

const PATH_GLASS =
  'M1692.819,630.223C1692.819,630.223 1787.106,1122.765 1804.463,1213.437C1806.247,1222.753 1805.388,1232.383 1801.983,1241.236C1789.728,1273.104 1760.099,1350.156 1760.099,1350.156C1642.641,1364.475 1517.374,1365.321 1456.212,1345.413C1456.212,1345.413 1429.521,1269.176 1418.707,1238.287C1415.778,1229.921 1415.087,1220.934 1416.705,1212.219C1433.02,1124.294 1524.701,630.223 1524.701,630.223L1692.819,630.223Z'

const SVG_M = { a: 1.489863, d: 1.489863, e: -899.588846, f: -627.849077 }

export const WORLD_GLASS = { x: 1208, y: 308, w: 586, h: 1078 }

export type LampFrame = {
  glass: LampBounds
  scale: number
}

export function frameFromGlassBounds(glass: LampBounds): LampFrame {
  return { glass, scale: glass.width / WORLD_GLASS.w }
}

function glassMatrix(frame: LampFrame): DOMMatrix {
  const { glass, scale } = frame
  const m = new DOMMatrix()
  m.translateSelf(glass.x, glass.y)
  m.scaleSelf(scale, scale)
  m.translateSelf(-WORLD_GLASS.x, -WORLD_GLASS.y)
  m.multiplySelf(new DOMMatrix([SVG_M.a, 0, 0, SVG_M.d, SVG_M.e, SVG_M.f]))
  return m
}

export function pushGlassClip(ctx: CanvasRenderingContext2D, frame: LampFrame): void {
  const path = new Path2D()
  path.addPath(new Path2D(PATH_GLASS), glassMatrix(frame))
  ctx.save()
  ctx.clip(path)
}

/** SVG glass outline only — no fill overlay. */
export function drawGlassOutline(ctx: CanvasRenderingContext2D, frame: LampFrame): void {
  const path = new Path2D()
  path.addPath(new Path2D(PATH_GLASS), glassMatrix(frame))
  ctx.save()
  ctx.strokeStyle = LAMP_COLORS.glassStroke
  ctx.lineWidth = 1.5
  ctx.globalAlpha = 0.55
  ctx.stroke(path)
  ctx.globalAlpha = 1
  ctx.restore()
}
