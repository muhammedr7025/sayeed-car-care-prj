import { z } from "zod";
import {
  VEHICLE_SEGMENTS,
  ROLES,
  JOB_STATUSES,
  BOOKING_STATUSES,
  BEFORE_PHOTO_ANGLES,
  FUEL_TYPES,
  SERVICE_TIERS,
  SIGN_OFF_METHODS,
  PAYMENT_MODES,
  CONSUMABLE_ITEMS,
  WALLET_REASONS,
  SUBSCRIPTION_CADENCES,
  SUBSCRIPTION_STATUSES,
} from "../domain";

/** Build a Zod enum from an `as const` string tuple defined in `domain.ts`. */
const zEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values as unknown as [T[number], ...T[number][]]);

export const VehicleSegmentSchema = zEnum(VEHICLE_SEGMENTS);
export const RoleSchema = zEnum(ROLES);
export const JobStatusSchema = zEnum(JOB_STATUSES);
export const BookingStatusSchema = zEnum(BOOKING_STATUSES);
export const BeforePhotoAngleSchema = zEnum(BEFORE_PHOTO_ANGLES);
export const FuelTypeSchema = zEnum(FUEL_TYPES);
export const ServiceTierSchema = zEnum(SERVICE_TIERS);
export const SignOffMethodSchema = zEnum(SIGN_OFF_METHODS);
export const PaymentModeSchema = zEnum(PAYMENT_MODES);
export const ConsumableItemSchema = zEnum(CONSUMABLE_ITEMS);
export const WalletReasonSchema = zEnum(WALLET_REASONS);
export const SubscriptionCadenceSchema = zEnum(SUBSCRIPTION_CADENCES);
export const SubscriptionStatusSchema = zEnum(SUBSCRIPTION_STATUSES);

/** An object keyed by every vehicle segment — used for base-price matrices. */
export const bySegment = <T extends z.ZodTypeAny>(value: T) =>
  z.object({
    HATCHBACK: value,
    SEDAN: value,
    SUV: value,
    LUXURY: value,
  });
