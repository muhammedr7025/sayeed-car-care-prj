export interface RenewalCandidate {
  id: string;
  status: string;
  currentPeriodEndIso: string;
}

/**
 * Which subscriptions are due to renew right now (SUB-6). Only `ACTIVE`
 * subscriptions past their `currentPeriodEnd` qualify — a `PAUSED` one never
 * bills while paused, and a `CANCELLED` one never bills again. The caller
 * (the renewal cron) is what makes this idempotent per period: a successful
 * renewal advances `currentPeriodEnd` into the future as part of the same
 * write that charges the customer, so the very next tick no longer finds it
 * due — there's no separate "already renewed today" flag to maintain.
 */
export function dueForRenewal(input: { subscriptions: readonly RenewalCandidate[]; nowIso: string }): string[] {
  const now = Date.parse(input.nowIso);
  return input.subscriptions
    .filter((s) => s.status === "ACTIVE" && Date.parse(s.currentPeriodEndIso) <= now)
    .map((s) => s.id);
}
