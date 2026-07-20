import type { SignedScore } from "@web/lib/project-map-scoring";
import type { ProjectMapNode } from "@web/lib/project-map-data";

/** Link-count filter on observations/recommendations, plus optional contested-only gate. */
export type ProjectMapScoreFilterState = {
  minLinks: number;
  requireDisprove: boolean;
};

export function computeScoreBounds(
  observations: ProjectMapNode[],
  recommendations: ProjectMapNode[]
): { min: number; max: number } {
  const links: number[] = [];
  for (const n of observations) links.push(totalLinks(n.signedScore));
  for (const n of recommendations) links.push(totalLinks(n.signedScore));
  const max = links.length === 0 ? 10 : Math.max(0, ...links);
  return { min: 0, max };
}

export function defaultScoreFilter(bounds: { min: number; max: number }): ProjectMapScoreFilterState {
  return { minLinks: 0, requireDisprove: false };
}

export function strongSupportScoreFilter(bounds: { min: number; max: number }): ProjectMapScoreFilterState {
  return { minLinks: Math.min(2, bounds.max), requireDisprove: false };
}

export function contestedScoreFilter(bounds: { min: number; max: number }): ProjectMapScoreFilterState {
  return { minLinks: 0, requireDisprove: true };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function clampScoreFilter(
  f: ProjectMapScoreFilterState,
  bounds: { min: number; max: number }
): ProjectMapScoreFilterState {
  const minLinks = clamp(f.minLinks ?? 0, bounds.min, bounds.max);
  return { minLinks, requireDisprove: f.requireDisprove };
}

function totalLinks(signedScore: SignedScore): number {
  return (signedScore.proves ?? 0) + (signedScore.disproves ?? 0) + (signedScore.neutral ?? 0);
}

export function passesScoreFilter(signedScore: SignedScore, f: ProjectMapScoreFilterState): boolean {
  if (f.requireDisprove && signedScore.disproves <= 0) return false;
  if (totalLinks(signedScore) < (f.minLinks ?? 0)) return false;
  return true;
}

export function isFullRangeScore(
  f: ProjectMapScoreFilterState,
  bounds: { min: number; max: number }
): boolean {
  return !f.requireDisprove && (f.minLinks ?? 0) <= bounds.min + 1e-9;
}

export function isStrongSupportPreset(
  f: ProjectMapScoreFilterState,
  bounds: { min: number; max: number }
): boolean {
  if (f.requireDisprove) return false;
  const expectedMin = Math.min(2, bounds.max);
  return (f.minLinks ?? 0) === expectedMin;
}

export function isContestedPreset(
  f: ProjectMapScoreFilterState,
  bounds: { min: number; max: number }
): boolean {
  return f.requireDisprove && (f.minLinks ?? 0) <= bounds.min + 1e-9;
}
