/** A customer's signup month and every subsequent month they had ≥1 booking
 *  in — the raw material for a cohort retention curve (MKT-3). */
export interface CustomerActivity {
  customerId: string;
  /** "YYYY-MM" */
  signupMonth: string;
  /** "YYYY-MM" months in which this customer had ≥1 booking. */
  activeMonths: readonly string[];
}

export interface CohortCurvePoint {
  monthsSinceSignup: number;
  /** % of the cohort active in this month. Month 0 is always 100 — everyone
   *  in the cohort exists by definition on their own signup month. */
  retainedPct: number;
  cohortSize: number;
}

export interface CohortRetention {
  cohortMonth: string;
  cohortSize: number;
  curve: CohortCurvePoint[];
}

/** "YYYY-MM" + n months, wrapping the year. */
function addMonths(yyyymm: string, n: number): string {
  const [year, month] = yyyymm.split("-").map(Number) as [number, number];
  const total = (year * 12 + (month - 1)) + n;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  return `${newYear}-${String(newMonth).padStart(2, "0")}`;
}

/**
 * Groups customers by signup month and computes, for each cohort, the % who
 * had ≥1 booking in each of the `maxMonthsSinceSignup` months following
 * signup (MKT-3). Cohorts are returned in signup-month order.
 */
export function computeCohortRetention(
  customers: readonly CustomerActivity[],
  maxMonthsSinceSignup: number,
): CohortRetention[] {
  const byMonth = new Map<string, CustomerActivity[]>();
  for (const customer of customers) {
    const bucket = byMonth.get(customer.signupMonth) ?? [];
    bucket.push(customer);
    byMonth.set(customer.signupMonth, bucket);
  }

  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cohortMonth, cohortCustomers]) => {
      const cohortSize = cohortCustomers.length;
      const curve: CohortCurvePoint[] = [];
      for (let n = 0; n <= maxMonthsSinceSignup; n += 1) {
        if (n === 0) {
          curve.push({ monthsSinceSignup: 0, retainedPct: 100, cohortSize });
          continue;
        }
        const targetMonth = addMonths(cohortMonth, n);
        const active = cohortCustomers.filter((c) => c.activeMonths.includes(targetMonth)).length;
        curve.push({ monthsSinceSignup: n, retainedPct: Math.round((active / cohortSize) * 100), cohortSize });
      }
      return { cohortMonth, cohortSize, curve };
    });
}
