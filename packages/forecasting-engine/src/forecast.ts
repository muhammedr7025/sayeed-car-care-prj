export interface DailyBookingCount {
  /** "YYYY-MM-DD" */
  date: string;
  bookingCount: number;
}

export interface ForecastPoint {
  date: string;
  forecastCount: number;
}

export interface ForecastParams {
  /** The last known day — the forecast covers the days *after* this one. */
  fromDate: string;
  horizonDays: number;
  /** Trailing days of history averaged into the forecast. Default 7. */
  windowDays?: number;
}

/** "YYYY-MM-DD" + n days (n may be negative), UTC — no DST ambiguity. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Simple moving-average demand forecast (FCT-1, PRD §15). Deliberately the
 * simplest model that satisfies the interface — the contract test locks the
 * input/output *shape*, not this specific model, so a later swap (seasonal
 * decomposition, etc.) only needs to satisfy the same shape. Every horizon
 * day gets the same value: the average of `bookingCount` over the trailing
 * `windowDays` ending at `fromDate` (or every available day, if there's
 * less history than the window — a new zone's short history still produces
 * a forecast, never an error). No history at all averages to `0`, not `NaN`.
 */
export function forecastDemand(
  history: readonly DailyBookingCount[],
  params: ForecastParams
): ForecastPoint[] {
  const windowDays = params.windowDays ?? 7;
  const windowStart = addDays(params.fromDate, -(windowDays - 1));
  const inWindow = history.filter((h) => h.date >= windowStart && h.date <= params.fromDate);
  const average = inWindow.length === 0 ? 0 : inWindow.reduce((sum, h) => sum + h.bookingCount, 0) / inWindow.length;
  const forecastCount = Math.round(average);

  const points: ForecastPoint[] = [];
  for (let i = 1; i <= params.horizonDays; i += 1) {
    points.push({ date: addDays(params.fromDate, i), forecastCount });
  }
  return points;
}
