export interface WinBackCandidate {
  customerId: string;
  /** `null` means the customer has never booked — excluded on purpose:
   *  win-back targets someone who used to book and stopped, not a
   *  never-converted lead (a distinct funnel, out of scope here). */
  lastBookingAtIso: string | null;
}

export interface DueWinBack {
  customerId: string;
  /** The `yyyy-mm` of `nowIso` — keeps a still-inactive customer from being
   *  messaged more than once per calendar month while still allowing a
   *  fresh message the following month if they remain inactive. */
  periodKey: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Which customers are win-back eligible right now (WA-6): no booking in at
 *  least `thresholdDays` days. */
export function dueForWinBack(input: {
  customers: readonly WinBackCandidate[];
  nowIso: string;
  thresholdDays: number;
}): DueWinBack[] {
  const now = Date.parse(input.nowIso);
  const periodKey = input.nowIso.slice(0, 7);
  const thresholdMs = input.thresholdDays * DAY_MS;

  return input.customers
    .filter((c) => c.lastBookingAtIso !== null && now - Date.parse(c.lastBookingAtIso) >= thresholdMs)
    .map((c) => ({ customerId: c.customerId, periodKey }));
}
