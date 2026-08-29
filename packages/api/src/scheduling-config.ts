export interface SchedulingConfig {
  dayStart: string;
  dayEnd: string;
  slotStepMinutes: number;
  utcOffsetMinutes: number;
  minLeadTimeMinutes: number;
  peakWindows: readonly { from: string; to: string }[];
}

/** Platform-wide default scheduling window (Bengaluru/IST) — a zone with no
 *  override (CITY-1) resolves to exactly this. */
export const DEFAULT_SCHEDULING: SchedulingConfig = {
  dayStart: "08:00",
  dayEnd: "20:00",
  slotStepMinutes: 30,
  utcOffsetMinutes: 330,
  minLeadTimeMinutes: 120,
  peakWindows: [{ from: "17:00", to: "21:00" }],
};

/** A zone's scheduling overrides (CITY-1) — every field optional, so a zone
 *  can override just its `utcOffsetMinutes` and keep the platform default's
 *  peak windows, or vice versa. Stored as a loosely-typed JSON blob at the
 *  repo layer (`ZoneRecord.schedulingConfig`), same convention as MKT-2's
 *  `Campaign.segmentFilter` — the real shape is owned here, not in
 *  `@sayyed/types`. */
export type SchedulingConfigOverride = Partial<SchedulingConfig>;

/**
 * Merges a zone's override over `DEFAULT_SCHEDULING`, field by field
 * (CITY-1/2) — the only place a caller should read scheduling config from,
 * instead of importing `DEFAULT_SCHEDULING` directly. Built as an explicit
 * per-field pick (not an object spread) so a malformed or stale JSON blob
 * can never leak an unrecognized key into the resolved config.
 */
export function resolveSchedulingConfig(
  override: SchedulingConfigOverride | null | undefined
): SchedulingConfig {
  return {
    dayStart: override?.dayStart ?? DEFAULT_SCHEDULING.dayStart,
    dayEnd: override?.dayEnd ?? DEFAULT_SCHEDULING.dayEnd,
    slotStepMinutes: override?.slotStepMinutes ?? DEFAULT_SCHEDULING.slotStepMinutes,
    utcOffsetMinutes: override?.utcOffsetMinutes ?? DEFAULT_SCHEDULING.utcOffsetMinutes,
    minLeadTimeMinutes: override?.minLeadTimeMinutes ?? DEFAULT_SCHEDULING.minLeadTimeMinutes,
    peakWindows: override?.peakWindows ?? DEFAULT_SCHEDULING.peakWindows,
  };
}
