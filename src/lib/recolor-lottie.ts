import type { LottieAnimationData } from "@/types/lottie";

/** Oat stroke on dark bg — matches Claude pictogram on charcoal */
const LIGHT_STROKE: [number, number, number, number] = [0.95, 0.93, 0.88, 1];
const LIGHT_MID: [number, number, number, number] = [0.89, 0.85, 0.8, 1];
const DARK_LUMINANCE = 0.35;

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function recolorChannel(k: number[]): number[] {
  if (k.length < 3 || typeof k[0] !== "number") return k;
  const [r, g, b, a = 1] = k;
  if (luminance(r, g, b) >= DARK_LUMINANCE) {
    return [LIGHT_MID[0], LIGHT_MID[1], LIGHT_MID[2], a];
  }
  return [LIGHT_STROKE[0], LIGHT_STROKE[1], LIGHT_STROKE[2], a];
}

function walk(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(walk);
  }

  if (value && typeof value === "object") {
    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};

    for (const [key, child] of Object.entries(input)) {
      if (
        key === "c" &&
        child &&
        typeof child === "object" &&
        "k" in (child as object)
      ) {
        const color = child as { a?: number; k?: unknown };
        if (
          color.a === 0 &&
          Array.isArray(color.k) &&
          typeof color.k[0] === "number"
        ) {
          output.c = { ...color, k: recolorChannel(color.k as number[]) };
          continue;
        }
      }
      output[key] = walk(child);
    }

    return output;
  }

  return value;
}

/** Remap near-black Lottie strokes/fills so animations read on #0a0a0a surfaces. */
export function recolorLottieForDarkBg(
  data: LottieAnimationData,
): LottieAnimationData {
  return walk(structuredClone(data)) as LottieAnimationData;
}
