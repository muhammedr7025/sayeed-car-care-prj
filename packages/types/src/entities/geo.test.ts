import { describe, it, expect } from "vitest";
import { AddressSchema, SocietySchema, ZoneSchema } from "./geo";

describe("AddressSchema", () => {
  const valid = {
    id: "a_1",
    ownerId: "u_1",
    line: "Prestige Lakeside Habitat, Tower 4",
    pincode: "560087",
    geo: { lat: 12.91, lng: 77.68 },
    createdAt: "2026-08-01T10:00:00+05:30",
  };

  it("defaults zoneId to null (not yet geocoded to a zone)", () => {
    expect(AddressSchema.parse(valid).zoneId).toBeNull();
  });

  it("rejects a 5-digit pincode", () => {
    expect(() => AddressSchema.parse({ ...valid, pincode: "56008" })).toThrow();
  });

  it("rejects an out-of-range latitude", () => {
    expect(() => AddressSchema.parse({ ...valid, geo: { lat: 120, lng: 77 } })).toThrow();
  });
});

describe("ZoneSchema", () => {
  const valid = {
    id: "z_1",
    name: "Sarjapur Road",
    hubId: "h_1",
    geofence: [
      { lat: 12.9, lng: 77.6 },
      { lat: 12.91, lng: 77.7 },
      { lat: 12.88, lng: 77.66 },
    ],
    createdAt: "2026-08-01T10:00:00+05:30",
  };

  it("accepts a triangle geofence and defaults active=true", () => {
    expect(ZoneSchema.parse(valid).active).toBe(true);
  });

  it("rejects a geofence with fewer than 3 points", () => {
    expect(() => ZoneSchema.parse({ ...valid, geofence: valid.geofence.slice(0, 2) })).toThrow();
  });
});

describe("SocietySchema", () => {
  const validSociety = {
    id: "s_1",
    name: "Prestige Lakeside",
    zoneId: "z_1",
    line: "Prestige Lakeside Habitat, Varthur Road",
    pincode: "560103",
    geo: { lat: 12.9716, lng: 77.5946 },
    createdAt: "2026-08-01T10:00:00+05:30",
  };

  it("parses a valid society", () => {
    expect(() => SocietySchema.parse(validSociety)).not.toThrow();
  });

  it("rejects a community discount over 100%", () => {
    expect(() => SocietySchema.parse({ ...validSociety, communityDiscountPct: 150 })).toThrow();
  });
});
