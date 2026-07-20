/** Match pixel-blob halo extent (see lava-lamp-v2/blobRenderPixel). */
export const BLOB_VISUAL_REACH_SCALE = 2.35
export const BLOB_VISUAL_PAD = 12

export function blobVisualRadius(radius: number): number {
  return radius * BLOB_VISUAL_REACH_SCALE + BLOB_VISUAL_PAD
}

/** Text obstacle radius — scales up for large/merged blobs so push matches glow. */
export function blobTextPushRadius(radius: number): number {
  const base = blobVisualRadius(radius)
  const largeBoost = Math.max(0, (radius - 36) / 42) * 0.38
  return base * (1 + largeBoost)
}

type SideBoundsInput = {
  textRegion: { x: number; width: number }
  innerReadLeft: number
  innerReadRight: number
}

/** Keep blob center so halo stays in gutter/lane — core never crosses into main text. */
export function blobHorizontalBounds(
  layout: SideBoundsInput,
  viewWidth: number,
  x: number,
  radius: number,
): { minX: number; maxX: number } {
  const reach = blobVisualRadius(radius)
  const colMid = layout.textRegion.x + layout.textRegion.width * 0.5
  const edgePad = 8

  if (x < colMid) {
    const minX = edgePad
    const maxVisual = layout.innerReadLeft - reach
    const maxCore = layout.innerReadLeft - radius
    return { minX, maxX: Math.max(minX, Math.min(maxVisual, maxCore)) }
  }

  const maxX = viewWidth - edgePad
  const minVisual = layout.innerReadRight + reach
  const minCore = layout.innerReadRight + radius
  return { minX: Math.min(maxX, Math.max(minVisual, minCore)), maxX }
}
