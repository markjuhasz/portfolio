export type LinkPolarity = "PROVES" | "DISPROVES" | "NEUTRAL";

export type SignedScore = {
  proves: number;
  disproves: number;
  neutral: number;
  score: number;
};

function asWeight(weight?: number | null): number {
  if (typeof weight !== "number" || Number.isNaN(weight) || weight <= 0) {
    return 1;
  }
  return weight;
}

export function polarityDelta(
  polarity: LinkPolarity,
  weight?: number | null
): number {
  const w = asWeight(weight);
  if (polarity === "PROVES") return w;
  if (polarity === "DISPROVES") return -w;
  return 0;
}

export function scoreFromPolarities(
  rows: Array<{ polarity: LinkPolarity; weight?: number | null }>
): SignedScore {
  let proves = 0;
  let disproves = 0;
  let neutral = 0;
  for (const row of rows) {
    const w = asWeight(row.weight);
    if (row.polarity === "PROVES") proves += w;
    else if (row.polarity === "DISPROVES") disproves += w;
    else neutral += w;
  }
  return {
    proves,
    disproves,
    neutral,
    score: proves - disproves
  };
}

