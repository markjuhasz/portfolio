/**
 * Reconciles recipe-need quantity vs store pack size so the basket total can be
 * `Sum(packs_needed * price_huf)` instead of `Sum(price_huf)`.
 *
 * Supports mass (g ↔ kg), volume (ml ↔ cl ↔ dl ↔ l), and count/piece families.
 * When units are incompatible or missing, returns `{ packs: 1, reconciled: false }` and the
 * caller treats the line as approximate.
 */

export type PackReconciliation = {
  /** Always >= 1; rounds up so we buy enough packs. */
  packs: number;
  /** False when units didn't align; the caller should label the line as approximate. */
  reconciled: boolean;
  note?: string;
};

type UnitFamily = 'mass' | 'volume' | 'count';

/** g is the canonical mass unit, ml the canonical volume unit, piece the canonical count unit. */
const FAMILIES: Record<string, { family: UnitFamily; toBase: number }> = {
  // mass
  g: { family: 'mass', toBase: 1 },
  gr: { family: 'mass', toBase: 1 },
  gram: { family: 'mass', toBase: 1 },
  grams: { family: 'mass', toBase: 1 },
  kg: { family: 'mass', toBase: 1000 },
  dkg: { family: 'mass', toBase: 10 }, // dekagram (HU)
  // volume
  ml: { family: 'volume', toBase: 1 },
  cl: { family: 'volume', toBase: 10 },
  dl: { family: 'volume', toBase: 100 },
  l: { family: 'volume', toBase: 1000 },
  liter: { family: 'volume', toBase: 1000 },
  litre: { family: 'volume', toBase: 1000 },
  // count
  piece: { family: 'count', toBase: 1 },
  pieces: { family: 'count', toBase: 1 },
  pc: { family: 'count', toBase: 1 },
  pcs: { family: 'count', toBase: 1 },
  db: { family: 'count', toBase: 1 }, // darab (HU)
  ea: { family: 'count', toBase: 1 },
  each: { family: 'count', toBase: 1 },
  unit: { family: 'count', toBase: 1 },
  units: { family: 'count', toBase: 1 },
};

function normalizeUnit(raw: string | null | undefined): {
  family: UnitFamily;
  toBase: number;
  normalized: string;
} | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  const entry = FAMILIES[key];
  if (entry) return { ...entry, normalized: key };
  // Tolerate "500 g" / "1.5 kg" pack strings where `packUnit` snuck in spacing.
  const compact = key.replace(/\s+/g, '');
  if (FAMILIES[compact]) return { ...FAMILIES[compact], normalized: compact };
  return null;
}

/**
 * Calculate packs needed (rounded up) for a given recipe need vs a store pack spec.
 * Returns `reconciled: false` when either side is missing or the unit families differ.
 */
export function packsNeeded(
  needQty: number | null | undefined,
  needUnit: string | null | undefined,
  packSize: number | null | undefined,
  packUnit: string | null | undefined
): PackReconciliation {
  const q = Number(needQty);
  const ps = Number(packSize);
  if (!Number.isFinite(q) || q <= 0) {
    return { packs: 1, reconciled: false, note: 'need_quantity_missing' };
  }
  if (!Number.isFinite(ps) || ps <= 0) {
    return { packs: 1, reconciled: false, note: 'pack_size_missing' };
  }
  const n = normalizeUnit(needUnit);
  const p = normalizeUnit(packUnit);
  if (!n || !p) {
    return { packs: 1, reconciled: false, note: 'unknown_unit' };
  }
  if (n.family !== p.family) {
    return { packs: 1, reconciled: false, note: 'incompatible_unit_family' };
  }
  const needBase = q * n.toBase;
  const packBase = ps * p.toBase;
  const raw = needBase / packBase;
  const packs = Math.max(1, Math.ceil(raw - 1e-9));
  return { packs, reconciled: true };
}

/**
 * Parse a free-form `retailer_catalog_products.pack_size` string (e.g. "500 g", "1,5 kg",
 * "6 db") together with the optional `unit` column. Returns the numeric size + canonical unit,
 * or null when we cannot extract both.
 */
export function parseRetailerPackSize(
  packSize: string | null | undefined,
  unit: string | null | undefined
): { size: number; unit: string } | null {
  const raw = (packSize ?? '').trim();
  if (!raw) {
    return null;
  }
  const m = raw.replace(',', '.').match(/(\d+(?:\.\d+)?)\s*([a-zA-Zöüóéúíű]+)?/);
  if (!m) return null;
  const size = Number(m[1]);
  if (!Number.isFinite(size) || size <= 0) return null;
  const embeddedUnit = (m[2] ?? '').trim().toLowerCase();
  const columnUnit = (unit ?? '').trim().toLowerCase();
  const chosen = embeddedUnit || columnUnit;
  if (!chosen) return null;
  return { size, unit: chosen };
}

