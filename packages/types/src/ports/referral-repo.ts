import type { ReferralCode, ReferralRedemption } from "../entities/referral";

export interface NewReferralRedemption {
  codeId: string;
  referrerCustomerId: string;
  referredCustomerId: string;
  referrerCreditPaise: number;
  referredCreditPaise: number;
}

/** Referral code + redemption persistence (REF-1/2, Phase 2). */
export interface ReferralRepo {
  /** Returns the customer's existing code, or creates one using `generateCode`
   *  (retrying on a collision — the repo owns that, not the caller). */
  getOrCreateForCustomer(customerId: string, generateCode: () => string): Promise<ReferralCode>;
  findByCode(code: string): Promise<ReferralCode | null>;
  /** `true` once this customer has ever redeemed *any* code as the referred
   *  party — the one-redemption-per-account fraud guard (REF-2). */
  hasRedeemed(customerId: string): Promise<boolean>;
  recordRedemption(input: NewReferralRedemption): Promise<ReferralRedemption>;
  redemptionsForReferrer(customerId: string): Promise<ReferralRedemption[]>;
}
