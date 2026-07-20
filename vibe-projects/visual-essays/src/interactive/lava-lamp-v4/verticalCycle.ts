/** phase 0 → top, 0.5 → bottom, 1 → top (full lamp stroke). */
export function yFromCyclePhase(top: number, bottom: number, phase: number): number {
  const p = ((phase % 1) + 1) % 1
  if (p < 0.5) {
    const t = p / 0.5
    return top + (bottom - top) * t
  }
  const t = (p - 0.5) / 0.5
  return bottom - (bottom - top) * t
}
