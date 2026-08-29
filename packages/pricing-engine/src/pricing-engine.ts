import type { Paise, VehicleSegment } from "@sayyed/types";

/**
 * THE PRICING ENGINE — single source of price truth (PRD §12; non-negotiable #3).
 *
 * Every price shown to a customer, worker or admin must come from `calculatePrice`.
 * No component, route handler or portal may do ad-hoc price arithmetic.
 *
 * Pure and stateless: the caller resolves the catalog item, add-ons and the
 * applicable price rules from the database and passes them in. The engine only
 * does deterministic arithmetic and itemisation.
 *
 * Formula (PRD §8.3):
 *   total = base(segment) + Σ add-ons + Σ surcharges − Σ discounts   (clamped ≥ 0)
 *
 * Percentage discounts are computed against the pre-discount total (base +
 * add-ons + surcharges), independent of their position in the discount list.
 */

export interface PricingService {
  id: string;
  name: string;
  /** Fixed price per vehicle segment, in integer paise (PRD §6, §11.1). */
  basePriceBySegment: Record<VehicleSegment, Paise>;
}

export interface PricingAddOn {
  id: string;
  name: string;
  pricePaise: Paise;
}

export type PricingSurcharge =
  | { code: "ZONE_OUT_OF_AREA"; amountPaise: Paise; label?: string }
  | { code: "PEAK_SLOT"; amountPaise: Paise; label?: string }
  /** PRICE-1/2 — computed by `computeDemandSurcharge`, opt-in per request;
   *  `calculatePrice` treats it like any other surcharge, no special-casing. */
  | { code: "DEMAND_SURGE"; amountPaise: Paise; label?: string };

export type PricingDiscount =
  | { code: "PROMO"; promoCode: string; percentOff?: number; amountOffPaise?: Paise; label?: string }
  | { code: "SUBSCRIPTION"; planId: string; percentOff: number; label?: string }
  | { code: "REFERRAL_CREDIT"; amountPaise: Paise; label?: string }
  | { code: "WALLET_CREDIT"; amountPaise: Paise; label?: string };

export interface PricingRequest {
  service: PricingService;
  segment: VehicleSegment;
  addOns?: PricingAddOn[];
  surcharges?: PricingSurcharge[];
  discounts?: PricingDiscount[];
}

export interface PricingLine {
  code: string;
  label: string;
  /** Negative for discount lines. */
  amountPaise: number;
}

export interface PricingBreakdown {
  base: PricingLine;
  addOns: PricingLine[];
  surcharges: PricingLine[];
  discounts: PricingLine[];
  /** base + Σ addOns + Σ surcharges + Σ discounts, clamped ≥ 0. */
  totalPaise: number;
  /** Deterministic correlation id — the same request always yields the same id,
   *  so any customer-facing price traces back to this exact call (PRD §12). */
  traceId: string;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

const DEFAULT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  ZONE_OUT_OF_AREA: "Out-of-zone travel surcharge",
  PEAK_SLOT: "Peak-slot surcharge",
  DEMAND_SURGE: "High-demand surcharge",
  PROMO: "Promo discount",
  SUBSCRIPTION: "Subscription discount",
  REFERRAL_CREDIT: "Referral credit",
  WALLET_CREDIT: "Wallet credit",
});

function assertNonNegativeInt(value: number, what: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new PricingError(`${what} must be a non-negative integer number of paise (got ${value})`);
  }
}

function assertPercent(value: number, what: string): void {
  if (typeof value !== "number" || Number.isNaN(value) || value <= 0 || value > 100) {
    throw new PricingError(`${what} must be a percentage in (0, 100] (got ${value})`);
  }
}

function labelFor(code: string, provided: string | undefined): string {
  return provided ?? DEFAULT_LABELS[code] ?? code;
}

/** Nominal (uncapped) value of one discount, computed against the pre-discount total. */
function discountValue(discount: PricingDiscount, preDiscountTotal: number): number {
  switch (discount.code) {
    case "PROMO": {
      if (discount.percentOff == null && discount.amountOffPaise == null) {
        throw new PricingError("promo discount needs percentOff or amountOffPaise");
      }
      if (discount.percentOff != null) {
        assertPercent(discount.percentOff, "promo percentOff");
        return Math.round((preDiscountTotal * discount.percentOff) / 100);
      }
      const amount = discount.amountOffPaise ?? 0;
      assertNonNegativeInt(amount, "promo amountOffPaise");
      return amount;
    }
    case "SUBSCRIPTION":
      assertPercent(discount.percentOff, "subscription percentOff");
      return Math.round((preDiscountTotal * discount.percentOff) / 100);
    case "REFERRAL_CREDIT":
      assertNonNegativeInt(discount.amountPaise, "referral credit");
      return discount.amountPaise;
    case "WALLET_CREDIT":
      assertNonNegativeInt(discount.amountPaise, "wallet credit");
      return discount.amountPaise;
  }
}

function sum(lines: readonly PricingLine[]): number {
  return lines.reduce((n, line) => n + line.amountPaise, 0);
}

/** Stable JSON with recursively sorted object keys — so trace ids do not depend
 *  on the key order the caller happened to build the request with. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/** FNV-1a (64-bit) over the canonical request — deterministic, dependency-free. */
function traceIdFor(request: PricingRequest): string {
  const canonical = canonicalJson(request);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= BigInt(canonical.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return `pt_${hash.toString(36)}`;
}

export function calculatePrice(request: PricingRequest): PricingBreakdown {
  const { service, segment, addOns = [], surcharges = [], discounts = [] } = request;

  const baseAmount = service.basePriceBySegment[segment];
  if (baseAmount == null) {
    throw new PricingError(`no base price configured for segment ${segment}`);
  }
  assertNonNegativeInt(baseAmount, `base price for segment ${segment}`);

  const base: PricingLine = {
    code: "BASE",
    label: `${service.name} (${segment})`,
    amountPaise: baseAmount,
  };

  const addOnLines: PricingLine[] = addOns.map((addOn) => {
    assertNonNegativeInt(addOn.pricePaise, `add-on "${addOn.id}" price`);
    return { code: `ADDON:${addOn.id}`, label: addOn.name, amountPaise: addOn.pricePaise };
  });

  const surchargeLines: PricingLine[] = surcharges.map((surcharge) => {
    assertNonNegativeInt(surcharge.amountPaise, `${surcharge.code} surcharge`);
    return {
      code: surcharge.code,
      label: labelFor(surcharge.code, surcharge.label),
      amountPaise: surcharge.amountPaise,
    };
  });

  const preDiscountTotal = base.amountPaise + sum(addOnLines) + sum(surchargeLines);

  // Apply discounts in list order, capping cumulatively so the total never goes
  // below zero while the breakdown still reconciles exactly.
  let remaining = preDiscountTotal;
  const discountLines: PricingLine[] = discounts.map((discount) => {
    const applied = Math.min(discountValue(discount, preDiscountTotal), remaining);
    remaining -= applied;
    return {
      code: discount.code,
      label: labelFor(discount.code, discount.label),
      amountPaise: -applied,
    };
  });

  return {
    base,
    addOns: addOnLines,
    surcharges: surchargeLines,
    discounts: discountLines,
    totalPaise: remaining,
    traceId: traceIdFor(request),
  };
}
