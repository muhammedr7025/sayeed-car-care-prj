const UTILIZATION_FLOOR_PCT = 70;
const UTILIZATION_CAP_PCT = 95;
const MAX_SURCHARGE_PCT = 25;

/**
 * Demand-responsive surcharge amount (PRICE-1, PRD §15's "dynamic pricing
 * refinement"). A stepped/linear schedule — 0% extra below 70% zone
 * utilization, scaling linearly up to a capped 25% extra at ≥95% — a
 * defensible, documented product decision, not a PRD-specified formula (the
 * PRD names the deliverable, not the curve). The caller resolves
 * `basePriceForSegmentPaise` and `utilizationPct` and passes the result
 * straight into `calculatePrice` as a `DEMAND_SURGE` surcharge line —
 * `calculatePrice` itself needs no change, since every surcharge is already
 * an opaque `{code, amountPaise}` to it.
 */
export function computeDemandSurcharge(utilizationPct: number, basePriceForSegmentPaise: number): number {
  if (!Number.isFinite(basePriceForSegmentPaise) || basePriceForSegmentPaise <= 0) return 0;
  if (!Number.isFinite(utilizationPct)) return 0;

  const clamped = Math.min(Math.max(utilizationPct, UTILIZATION_FLOOR_PCT), UTILIZATION_CAP_PCT);
  const range = UTILIZATION_CAP_PCT - UTILIZATION_FLOOR_PCT;
  const surchargePct = ((clamped - UTILIZATION_FLOOR_PCT) / range) * MAX_SURCHARGE_PCT;

  return Math.round((basePriceForSegmentPaise * surchargePct) / 100);
}
