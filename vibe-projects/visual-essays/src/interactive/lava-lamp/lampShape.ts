import type { LampBounds } from './scene'

/** Tapered glass vessel — narrow at top, wider at base, slight mid bulge. */
export function lampWidthAtY(bounds: LampBounds, y: number): number {
  const t = Math.max(0, Math.min(1, (y - bounds.y) / bounds.height))
  const ease = t * t * (3 - 2 * t)
  const topW = bounds.width * 0.78
  const botW = bounds.width * 1
  const bulge = 1 + 0.05 * Math.sin(t * Math.PI)
  return (topW + (botW - topW) * ease) * bulge
}

export function lampCenterX(bounds: LampBounds): number {
  return bounds.x + bounds.width / 2
}

export function isInsideLamp(bounds: LampBounds, x: number, y: number): boolean {
  if (y < bounds.y || y > bounds.y + bounds.height) return false
  const half = lampWidthAtY(bounds, y) / 2
  return Math.abs(x - lampCenterX(bounds)) <= half
}

export function lampVesselPath(ctx: CanvasRenderingContext2D, bounds: LampBounds): void {
  const cx = lampCenterX(bounds)
  const top = bounds.y
  const bottom = bounds.y + bounds.height
  const steps = 24
  const left: [number, number][] = []
  const right: [number, number][] = []

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const y = top + (bottom - top) * t
    const half = lampWidthAtY(bounds, y) / 2
    left.push([cx - half, y])
    right.push([cx + half, y])
  }

  ctx.moveTo(left[0][0], left[0][1])
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1])
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1])
  ctx.closePath()
}

export function constrainToLamp(bounds: LampBounds, x: number, y: number, radius: number): {
  x: number
  y: number
} {
  const cx = lampCenterX(bounds)
  const top = bounds.y + radius
  const bottom = bounds.y + bounds.height - radius
  let ny = Math.max(top, Math.min(bottom, y))
  const half = lampWidthAtY(bounds, ny) / 2 - radius * 0.85
  let nx = Math.max(cx - half, Math.min(cx + half, x))
  return { x: nx, y: ny }
}
