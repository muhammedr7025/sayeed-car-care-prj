import { MAX_TIP_PAISE } from "@sayyed/types";

export { MAX_TIP_PAISE };

const TIP_PERCENTAGES = [10, 15, 20] as const;
const ROUND_TO_PAISE = 1_000; // nearest ₹10

/**
 * Suggested tip amounts for a completed service (TIP-1) — 10 / 15 / 20% of the
 * service total, each rounded to the nearest ₹10 and capped at `MAX_TIP_PAISE`.
 * Zeros and duplicates (which small totals produce once rounded) are dropped, so
 * the result is 0–3 distinct amounts in ascending order. Pure: the tip itself is
 * voluntary, but the *amounts we put in front of the customer* are price math,
 * so they live here (non-negotiable #3).
 */
export function suggestTipPresets(serviceTotalPaise: number): number[] {
  if (!Number.isFinite(serviceTotalPaise) || serviceTotalPaise <= 0) return [];

  const seen = new Set<number>();
  for (const pct of TIP_PERCENTAGES) {
    const raw = (serviceTotalPaise * pct) / 100;
    const rounded = Math.min(Math.round(raw / ROUND_TO_PAISE) * ROUND_TO_PAISE, MAX_TIP_PAISE);
    if (rounded > 0) seen.add(rounded);
  }
  return [...seen].sort((a, b) => a - b);
}
