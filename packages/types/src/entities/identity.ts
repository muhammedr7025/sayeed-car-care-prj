import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PhoneE164Schema } from "../primitives";
import { RoleSchema, VehicleSegmentSchema, FuelTypeSchema } from "../schemas/enums";

/** PRD §18 `User`. Canonical record — the raw `phone` here is masked at the
 *  Worker-Portal API boundary, never in this entity (non-negotiable #5). */
export const UserSchema = z.object({
  id: IdSchema,
  role: RoleSchema,
  fullName: z.string().min(1).max(120),
  phone: PhoneE164Schema,
  email: z.string().email().optional(),
  /** Manager only: zones this user is scoped to (PRD §7.2). */
  zoneIds: z.array(IdSchema).default([]),
  /** Worker only: false until Admin verifies KYC / onboarding (PRD §9.1, §11.3). */
  verified: z.boolean().default(false),
  createdAt: IsoDateTimeSchema,
});
export type User = z.infer<typeof UserSchema>;

/** PRD §18 `Vehicle`. */
export const VehicleSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  segment: VehicleSegmentSchema,
  make: z.string().min(1),
  model: z.string().min(1),
  variant: z.string().optional(),
  year: z.number().int().gte(1980).lte(2100).optional(),
  plate: z.string().min(4).max(16).optional(),
  fuelType: FuelTypeSchema.optional(),
  photoStorageKeys: z.array(z.string().min(1)).default([]),
  conditionNotes: z.string().max(2000).optional(),
  createdAt: IsoDateTimeSchema,
});
export type Vehicle = z.infer<typeof VehicleSchema>;
