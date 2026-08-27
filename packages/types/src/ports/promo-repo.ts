/**
 * A resolved, currently-redeemable promo (PRICE-1). Shaped to drop straight
 * into `@sayyed/pricing-engine`'s `PricingDiscount` (`{ code: "PROMO", ... }`)
 * — the router adds the discriminant, this only carries the looked-up values.
 */
export interface PromoLookup {
  code: string;
  percentOff?: number;
  amountOffPaise?: number;
}

export interface PromoRepo {
  /**
   * An active, unexpired promo by code, or `null` for anything that isn't
   * currently redeemable (unknown code, inactive, expired) — the caller
   * treats every `null` the same way (a rejected promo code), never
   * silently ignoring it. Redemption-count limits (`maxRedemptions`) are a
   * later enhancement (needs a live count against `Booking.promoCode`).
   */
  findActiveByCode(code: string, nowMs: number): Promise<PromoLookup | null>;
}
