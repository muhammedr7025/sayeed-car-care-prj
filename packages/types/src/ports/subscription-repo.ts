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

/** Customer subscription persistence (SUB-2). Plan CRUD is `SubscriptionPlanRepo`. */
export interface SubscriptionRepo {
  getActiveForCustomer(customerId: string): Promise<Subscription | null>;
  getById(id: string): Promise<Subscription | null>;
  /** Throws `ActiveSubscriptionExistsError` if the customer already has one. */
  create(input: NewSubscription): Promise<Subscription>;
}
