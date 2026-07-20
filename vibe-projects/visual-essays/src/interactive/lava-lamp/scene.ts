export type Blob = {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  heat: number
  textChunkIndex: number
  mergeCooldown?: number
  splitCooldown?: number
  /** User toggled pause (click without drag). */
  paused?: boolean
  /** v4: lane id (spawn grouping only). */
  cycleKey?: string
  /** @deprecated migrated to cycleLeg / cycleTraveled on first step. */
  cyclePhase?: number
  /** @deprecated migrated to cycleSpeedBase. */
  cycleSpeed?: number
  /** Current leg: toward viewport bottom or top. */
  cycleLeg?: 'down' | 'up'
  /** Pixels traveled on the current leg (stroke = viewport height). */
  cycleTraveled?: number
  /** Max vertical speed in px/s; never exceeded. */
  cycleSpeedBase?: number
  /** 0.3–1; wanders down only. */
  cycleSpeedMul?: number
  cycleDriftSeed?: number
}

export type LampBounds = {
  x: number
  y: number
  width: number
  height: number
}

export type LavaScene = {
  blobs: Blob[]
  bounds: LampBounds
  cursor: { x: number; y: number; active: boolean }
  lampFont: string
  lineHeight: number
  canvasWidth: number
  canvasHeight: number
}

export function createInitialScene(
  canvasWidth: number,
  canvasHeight: number,
  glass: LampBounds,
  blobCount: number,
): LavaScene {
  const blobs: Blob[] = []
  for (let i = 0; i < blobCount; i++) {
    blobs.push({
      id: `blob-${i}`,
      x: glass.x + glass.width * (0.28 + Math.random() * 0.44),
      y: glass.y + glass.height * (0.35 + Math.random() * 0.4),
      vx: (Math.random() - 0.5) * 0.2,
      vy: (Math.random() - 0.5) * 0.1,
      radius: 18 + Math.random() * 14,
      heat: 0.45 + Math.random() * 0.45,
      textChunkIndex: 0,
    })
  }
  return {
    blobs,
    bounds: glass,
    cursor: { x: canvasWidth / 2, y: canvasHeight / 2, active: false },
    lampFont: '9px "IBM Plex Mono", monospace',
    lineHeight: 11,
    canvasWidth,
    canvasHeight,
  }
}

export function repositionBlobsToBounds(scene: LavaScene): void {
  const { bounds, blobs } = scene
  const pad = 20
  for (const b of blobs) {
    b.x = Math.max(bounds.x + pad, Math.min(bounds.x + bounds.width - pad, b.x))
    b.y = Math.max(bounds.y + pad, Math.min(bounds.y + bounds.height - pad, b.y))
  }
}
