import type { Subscription } from "../entities/subscription";

export interface NewSubscription {
  customerId: string;
  planId: string;
  currentPeriodEnd: string;
  creditsRemaining: number;
}

/** A customer tried to subscribe while already having an active subscription
 *  (SUB-2) — one active subscription per customer at a time. */
export class ActiveSubscriptionExistsError extends Error {
  constructor(public readonly customerId: string) {
    super(`customer ${customerId} already has an active subscription`);
    this.name = "ActiveSubscriptionExistsError";
  }
}

export type SubscriptionPatch = Partial<
  Pick<Subscription, "status" | "currentPeriodEnd" | "creditsRemaining" | "pausedAt" | "planId">
>;

/** A booking tried to redeem a credit from a subscription that has none left
 *  (SUB-5). Blocking, not a pay-as-you-go fallback — a documented product
 *  decision, not an oversight. */
export class NoCreditsRemainingError extends Error {
  constructor(public readonly subscriptionId: string) {
    super(`subscription ${subscriptionId} has no credits remaining`);
    this.name = "NoCreditsRemainingError";
  }
}

/** Customer subscription persistence (SUB-2/4). Plan CRUD is `SubscriptionPlanRepo`. */
export interface SubscriptionRepo {
  getActiveForCustomer(customerId: string): Promise<Subscription | null>;
  /** The customer's `ACTIVE` or `PAUSED` subscription, if any (SUB-7) —
   *  broader than `getActiveForCustomer`, which exists specifically to
   *  enforce "one active subscription at a time" and would otherwise hide
   *  a paused subscription from the customer's own account view, leaving
   *  them no way to find it again to resume. */
  getCurrentForCustomer(customerId: string): Promise<Subscription | null>;
  getById(id: string): Promise<Subscription | null>;
  /** Throws `ActiveSubscriptionExistsError` if the customer already has one. */
  create(input: NewSubscription): Promise<Subscription>;
  /** Pause/resume/cancel/upgrade (SUB-4) all go through this — the state
   *  machine and any derived math (extended period end, prorated credits)
   *  live in the router, not here; this just persists the result. */
  patch(id: string, patch: SubscriptionPatch): Promise<Subscription>;
  /** Decrements `creditsRemaining` by 1 (SUB-5). The check-and-write is one
   *  call specifically so two near-simultaneous redemptions against the same
   *  subscription can't both succeed — throws `NoCreditsRemainingError`
   *  instead of ever going negative. */
  redeemCredit(id: string): Promise<Subscription>;
}
