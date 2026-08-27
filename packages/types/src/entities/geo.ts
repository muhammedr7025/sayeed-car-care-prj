import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PincodeSchema, GeoPointSchema } from "../primitives";

/** PRD §18 `Address`. `zoneId` is null until reverse-geocoded to a serviceable
 *  zone (PRD §8.2). */
export const AddressSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  line: z.string().min(1).max(300),
  pincode: PincodeSchema,
  geo: GeoPointSchema,
  societyId: IdSchema.optional(),
  zoneId: IdSchema.nullable().default(null),
  towerOrBlock: z.string().max(60).optional(),
  flatOrUnit: z.string().max(60).optional(),
  parkingSlot: z.string().max(60).optional(),
  createdAt: IsoDateTimeSchema,
});
export type Address = z.infer<typeof AddressSchema>;

/** PRD §18 `Society/RWAPartnership` (customer-facing subset). Gate contact is a
 *  masked proxy token, never a raw number (non-negotiable #5, PRD §13). */
export const SocietySchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  zoneId: IdSchema,
  /** The society's own registered address (LOC-3) — lets "search for your
   *  address" match a partnered society by name and geocode straight to its
   *  pin, without needing a live Places/geocoding key (`INF-5`) for the
   *  common case of a customer typing their apartment complex's name. */
  line: z.string().min(1).max(300),
  pincode: PincodeSchema,
  geo: GeoPointSchema,
  gateContactName: z.string().max(120).optional(),
  gateContactProxyToken: z.string().min(1).optional(),
  accessProtocol: z.string().max(2000).optional(),
  communityDiscountPct: z.number().gte(0).lte(100).optional(),
  createdAt: IsoDateTimeSchema,
});
export type Society = z.infer<typeof SocietySchema>;

/** PRD §18 `Zone/Hub` — the serviceable geofenced area (PRD §8.2, §11.2). */
export const ZoneSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  hubId: IdSchema,
  active: z.boolean().default(true),
  /** Geofence polygon — at least 3 points. */
  geofence: z.array(GeoPointSchema).min(3),
  createdAt: IsoDateTimeSchema,
});
export type Zone = z.infer<typeof ZoneSchema>;

/** PRD §18 `Zone/Hub` — the physical hub a Manager runs and workers restock at. */
export const HubSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  managerId: IdSchema,
  geo: GeoPointSchema,
  createdAt: IsoDateTimeSchema,
});
export type Hub = z.infer<typeof HubSchema>;
