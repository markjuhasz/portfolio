/**
 * Adult energy estimates for planning only — not medical advice.
 * Uses Mifflin–St Jeor (1990) for RMR and standard activity factors.
 */

export type Sex = 'female' | 'male';
export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

/** Harris–Benedict-style activity multipliers applied to RMR (common in public health tools) */
const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

/** kcal commonly equated to ~1 kg adipose tissue change (approximation) */
const KCAL_PER_KG_FAT = 7700;

/** Conservative deficit for sustainable loss (kcal/day) — aligns with ~0.45–0.5 kg/week */
const DEFAULT_DEFICIT_KCAL = 500;

/** Do not recommend daily intake below these (general dietetics guidance for unsupervised adults) */
const MIN_INTAKE_FEMALE = 1200;
const MIN_INTAKE_MALE = 1500;

/** Cap deficit so estimated intake stays above minimum (when possible) */
const MAX_DEFICIT_KCAL = 750;

export type WeightIntent = 'lose' | 'maintain' | 'gain';

export function bmrMifflinStJeor(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: Sex
): number {
  const w = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return sex === 'male' ? w + 5 : w - 161;
}

export function tdeeFromBmr(bmr: number, activity: ActivityLevel): number {
  return bmr * ACTIVITY_FACTOR[activity];
}

export function classifyWeightIntent(
  currentKg: number,
  goalKg: number
): WeightIntent {
  if (goalKg < currentKg - 0.1) return 'lose';
  if (goalKg > currentKg + 0.1) return 'gain';
  return 'maintain';
}

export type CaloriePlanResult = {
  bmr: number;
  tdee: number;
  intent: WeightIntent;
  /** Recommended daily calories for meals (rounded) */
  targetKcal: number;
  /** Energy deficit (loss) or surplus (gain) vs TDEE */
  energyDelta: number;
  /** Explained deficit/surplus used for timeline */
  effectiveWeeklyLossKg: number;
  /** Months to reach goal weight at that rate (null if maintain or invalid) */
  monthsToGoal: number | null;
  /** Human-readable range, e.g. "about 4–5 months" */
  timelineLabel: string | null;
  notes: string[];
};

function roundMonths(m: number): string {
  if (m < 1.5) return 'about 1 month';
  const low = Math.floor(m);
  const high = Math.ceil(m);
  if (low === high) return `about ${low} month${low === 1 ? '' : 's'}`;
  return `about ${low}–${high} months`;
}

/**
 * Builds a conservative calorie target and timeline for adults.
 * Assumes goal is pursued with moderate, sustainable energy change — not rapid loss.
 */
export function buildCaloriePlan(input: {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  currentWeightKg: number;
  goalWeightKg: number;
  activity: ActivityLevel;
}): CaloriePlanResult {
  const notes: string[] = [];
  const {
    sex,
    ageYears,
    heightCm,
    currentWeightKg,
    goalWeightKg,
    activity,
  } = input;

  const bmr = bmrMifflinStJeor(currentWeightKg, heightCm, ageYears, sex);
  const tdee = tdeeFromBmr(bmr, activity);
  const intent = classifyWeightIntent(currentWeightKg, goalWeightKg);
  const minIntake = sex === 'male' ? MIN_INTAKE_MALE : MIN_INTAKE_FEMALE;

  if (intent === 'maintain') {
    return {
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      intent,
      targetKcal: Math.round(tdee),
      energyDelta: 0,
      effectiveWeeklyLossKg: 0,
      monthsToGoal: null,
      timelineLabel: null,
      notes: [
        'At maintenance, aim near your estimated TDEE; adjust with hunger, training, and a clinician if needed.',
      ],
    };
  }

  if (intent === 'lose') {
    const kgToLose = currentWeightKg - goalWeightKg;
    if (tdee <= minIntake) {
      notes.push(
        'Your estimated daily needs are very low — fat-loss pacing is uncertain without a clinical assessment. Shown calories are approximate.'
      );
    }
    let deficit = Math.min(DEFAULT_DEFICIT_KCAL, MAX_DEFICIT_KCAL);
    let target = tdee - deficit;

    if (target < minIntake) {
      deficit = Math.max(0, tdee - minIntake);
      notes.push(
        `Your estimated needs are modest; we reduced the deficit so daily calories stay near a common safe minimum (~${minIntake} kcal) for adults.`
      );
    }

    deficit = Math.min(deficit, MAX_DEFICIT_KCAL);
    target = tdee - deficit;

    if (target < minIntake) {
      target = minIntake;
      deficit = Math.max(0, tdee - minIntake);
      notes.push(
        'Daily target uses a common minimum for self-guided plans. A registered dietitian can tailor this if you have health conditions.'
      );
    }

    const weeklyLossKg = (deficit * 7) / KCAL_PER_KG_FAT;
    const weeks = weeklyLossKg > 0 ? kgToLose / weeklyLossKg : Infinity;
    const months = weeks / 4.345;

    let timelineLabel: string | null = null;
    if (Number.isFinite(months) && months > 0 && weeklyLossKg > 0.02) {
      timelineLabel = roundMonths(months);
    }

    notes.push(
      'Rough pace assumes consistent intake; real progress varies with water, muscle, and adherence.'
    );

    return {
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      intent,
      targetKcal: Math.round(target),
      energyDelta: -Math.round(deficit),
      effectiveWeeklyLossKg: weeklyLossKg,
      monthsToGoal: Number.isFinite(months) ? months : null,
      timelineLabel,
      notes,
    };
  }

  /* gain */
  const kgToGain = goalWeightKg - currentWeightKg;
  const surplus = 350;
  let target = tdee + surplus;
  const weeklyGainKg = (surplus * 7) / KCAL_PER_KG_FAT;
  const weeks = weeklyGainKg > 0 ? kgToGain / weeklyGainKg : Infinity;
  const months = weeks / 4.345;

  let timelineLabel: string | null = null;
  if (Number.isFinite(months) && months > 0) {
    timelineLabel = roundMonths(months);
  }

  notes.push(
    'Lean gain is slow; this uses a modest surplus. Strength training and protein matter more than speed.'
  );

  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    intent,
    targetKcal: Math.round(target),
    energyDelta: surplus,
    effectiveWeeklyLossKg: weeklyGainKg,
    monthsToGoal: Number.isFinite(months) ? months : null,
    timelineLabel,
    notes,
  };
}
