import { z } from "zod";

/**
 * Shared value primitives. Every entity schema is built from these so that
 * "money is integer paise", "phones are E.164", "timestamps carry an offset"
 * etc. are enforced in exactly one place.
 */

/** Opaque identifier (CUID / UUID string), non-empty. */
export const IdSchema = z.string().min(1);
export type Id = z.infer<typeof IdSchema>;

/** Money as integer paise — never negative, never a float (PRD-wide invariant). */
export const PaiseSchema = z.number().int().nonnegative();
export type Paise = z.infer<typeof PaiseSchema>;

/** Signed integer paise — for ledger / discount lines that may be negative. */
export const SignedPaiseSchema = z.number().int();
export type SignedPaise = z.infer<typeof SignedPaiseSchema>;

/** ISO-8601 timestamp string with a timezone offset (or Z). */
export const IsoDateTimeSchema = z.string().datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

/** Indian mobile number in E.164 form, e.g. +919886124821. */
export const PhoneE164Schema = z.string().regex(/^\+91[6-9]\d{9}$/, "must be +91 followed by a 10-digit Indian mobile");
export type PhoneE164 = z.infer<typeof PhoneE164Schema>;

/** 6-digit Indian PIN code. */
export const PincodeSchema = z.string().regex(/^\d{6}$/, "must be a 6-digit PIN code");
export type Pincode = z.infer<typeof PincodeSchema>;

/** SHA-256 hex digest — used as the idempotency key for photo uploads. */
export const Sha256HexSchema = z.string().regex(/^[a-f0-9]{64}$/, "must be a 64-char lowercase hex sha-256");

export const GeoPointSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
});
export type GeoPoint = z.infer<typeof GeoPointSchema>;
