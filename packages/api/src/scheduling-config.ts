/** Default scheduling window. TODO(ADM-2): make this admin-configurable per zone. */
export const DEFAULT_SCHEDULING = {
  dayStart: "08:00",
  dayEnd: "20:00",
  slotStepMinutes: 30,
  utcOffsetMinutes: 330,
  minLeadTimeMinutes: 120,
  peakWindows: [{ from: "17:00", to: "21:00" }],
} as const;
