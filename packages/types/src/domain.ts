/**
 * Shared domain vocabulary for all four portals.
 * Derived from PRD §6 (pricing model), §8.6 (status stepper), §9.2 (before-photos),
 * §7.3 / §11.6 (RBAC roles) and §18 (data entities).
 *
 * Keep this package free of runtime/feature logic — it is the type contract only.
 */

export const VEHICLE_SEGMENTS = ["HATCHBACK", "SEDAN", "SUV", "LUXURY"] as const;
export type VehicleSegment = (typeof VEHICLE_SEGMENTS)[number];

export const ROLES = ["customer", "worker", "manager", "admin", "super_admin"] as const;
export type Role = (typeof ROLES)[number];

/**
 * Job execution status stepper (PRD §8.6).
 * The transition ARRIVED → IN_PROGRESS is the one gated by the mandatory
 * before-photo rule (PRD §9.2, §13; non-negotiable #2).
 */
export const JOB_STATUSES = [
  "ASSIGNED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_PROGRESS",
  "ADDITIONAL_WORK",
  "COMPLETED",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/**
 * Guided multi-angle before-photo set (PRD §9.2).
 * A job cannot progress past ARRIVED until every required angle is captured.
 */
export const BEFORE_PHOTO_ANGLES = [
  "FRONT",
  "REAR",
  "LEFT",
  "RIGHT",
  "INTERIOR_FRONT",
  "INTERIOR_REAR",
  "ODOMETER",
  "EXISTING_DAMAGE",
] as const;
export type BeforePhotoAngle = (typeof BEFORE_PHOTO_ANGLES)[number];

/** Angles that must be present before ARRIVED → IN_PROGRESS is allowed. */
export const REQUIRED_BEFORE_PHOTO_ANGLES: readonly BeforePhotoAngle[] = [
  "FRONT",
  "REAR",
  "LEFT",
  "RIGHT",
  "INTERIOR_FRONT",
] as const;

/**
 * Angles that must be present before `IN_PROGRESS`/`ADDITIONAL_WORK` →
 * `COMPLETED` is allowed (JOB-5) — the same angles as the before-photo set,
 * mirrored, so the customer gets a matching before/after comparison.
 */
export const REQUIRED_AFTER_PHOTO_ANGLES: readonly BeforePhotoAngle[] = REQUIRED_BEFORE_PHOTO_ANGLES;

/**
 * Booking lifecycle (PRD §5, §12). Distinct from JOB_STATUSES — a Booking is
 * IN_SERVICE while its Job walks the job execution stepper.
 */
export const BOOKING_STATUSES = [
  "DRAFT",
  "PENDING_PAYMENT",
  "CONFIRMED",
  "WORKER_ASSIGNED",
  "IN_SERVICE",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Vehicle fuel type (PRD §8.1 — gates EV-specific care add-ons later). */
export const FUEL_TYPES = ["PETROL", "DIESEL", "EV", "HYBRID", "CNG"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

/** Service catalog tiers (PRD §8.3). */
export const SERVICE_TIERS = [
  "EXPRESS_WASH",
  "PREMIUM_WASH",
  "INTERIOR_DETAILING",
  "FULL_DETAILING",
  "CERAMIC_COATING",
  "PPF_LEADGEN",
  "MAINTENANCE_PLAN",
] as const;
export type ServiceTier = (typeof SERVICE_TIERS)[number];

/** How handover sign-off was recorded (JOB-5, PRD §9.2): the customer signs
 *  in person, or — when absent — confirms via an OTP sent to their phone. */
export const SIGN_OFF_METHODS = ["SIGNATURE", "OTP"] as const;
export type SignOffMethod = (typeof SIGN_OFF_METHODS)[number];

/**
 * When the customer pays (PAY-3): `PAY_NOW` (prepay, the default — Razorpay
 * before the booking confirms) or `PAY_AFTER` (the detailer collects
 * cash/UPI at job completion; only offered where a zone has it enabled).
 */
export const PAYMENT_MODES = ["PAY_NOW", "PAY_AFTER"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

/** Upper bound for a post-service tip (TIP-1), in paise — ₹2,000. A voluntary
 *  amount, tracked as its own line, never part of the service total or the GST
 *  invoice. */
export const MAX_TIP_PAISE = 200_000;

/** Consumables a worker logs against a job (WKR-2, inventory-light). */
export const CONSUMABLE_ITEMS = [
  "MICROFIBER_CLOTH",
  "SHAMPOO_ML",
  "WAX_ML",
  "INTERIOR_CLEANER_ML",
  "TIRE_SHINE_ML",
] as const;
export type ConsumableItem = (typeof CONSUMABLE_ITEMS)[number];

/** Cumulative usage of an item within a manager's lookback window at or above
 *  this triggers a restock alert (WKR-2). Deliberately per-item, not a single
 *  global number — a wipe cloth and a bottle of wax deplete at very different
 *  rates. */
export const RESTOCK_THRESHOLDS: Record<ConsumableItem, number> = {
  MICROFIBER_CLOTH: 50,
  SHAMPOO_ML: 5_000,
  WAX_ML: 3_000,
  INTERIOR_CLEANER_ML: 4_000,
  TIRE_SHINE_ML: 2_000,
};

/** Why a wallet ledger entry exists (WAL-1, Phase 2). Every credit/debit is
 *  traceable back to the flow that caused it — never an unexplained number. */
export const WALLET_REASONS = [
  "REFERRAL_CREDIT",
  "CANCELLATION_CREDIT",
  "SUBSCRIPTION_TOPUP",
  "CHECKOUT_REDEMPTION",
  "ADMIN_ADJUSTMENT",
] as const;
export type WalletReason = (typeof WALLET_REASONS)[number];

/** A worker is "punctual" for a job if they arrived within this many minutes
 *  of the booking's slot start (PERF-1). Grace, not a hard SLA cutoff — the
 *  zone-level SLA-breach count (ManagerDashboardRepo) is the harder signal. */
export const PUNCTUALITY_GRACE_MINUTES = 15;

/** Wallet credit each party receives on a successful referral redemption
 *  (REF-2), in paise — ₹200 each. Flat for Phase 2; admin-configurable is a
 *  documented follow-up, not a Phase 2 requirement. */
export const REFERRAL_CREDIT_PAISE = 200_00;

/** Subscription billing cadence (SUB-1, PRD §8.5). */
export const SUBSCRIPTION_CADENCES = ["MONTHLY", "QUARTERLY"] as const;
export type SubscriptionCadence = (typeof SUBSCRIPTION_CADENCES)[number];

/** Subscription lifecycle status (SUB-2). `PAUSED` is a distinct state from
 *  `CANCELLED` on purpose (PRD §16) — pausing doesn't consume the billing
 *  clock or credits, cancelling ends the subscription for good. */
export const SUBSCRIPTION_STATUSES = ["ACTIVE", "PAUSED", "CANCELLED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** A customer with no booking in this many days is win-back eligible (WA-6). */
export const WIN_BACK_THRESHOLD_DAYS = 30;
