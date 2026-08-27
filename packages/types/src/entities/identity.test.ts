import { describe, it, expect } from "vitest";
import { UserSchema, VehicleSchema } from "./identity";

const validUser = {
  id: "u_1",
  role: "customer",
  fullName: "Priya S",
  phone: "+919886124821",
  createdAt: "2026-08-01T10:00:00+05:30",
};

describe("UserSchema", () => {
  it("accepts a valid customer and applies defaults", () => {
    const u = UserSchema.parse(validUser);
    expect(u.zoneIds).toEqual([]);
    expect(u.verified).toBe(false);
  });

  it("rejects a bare 10-digit phone (must be E.164 +91…)", () => {
    expect(() => UserSchema.parse({ ...validUser, phone: "9886124821" })).toThrow();
  });

  it("rejects an unknown role", () => {
    expect(() => UserSchema.parse({ ...validUser, role: "root" })).toThrow();
  });
});

describe("VehicleSchema", () => {
  const validVehicle = {
    id: "v_1",
    ownerId: "u_1",
    segment: "LUXURY",
    make: "BMW",
    model: "5 Series",
    createdAt: "2026-08-01T10:00:00+05:30",
  };

  it("accepts a valid vehicle and defaults photoStorageKeys", () => {
    expect(VehicleSchema.parse(validVehicle).photoStorageKeys).toEqual([]);
  });

  it("rejects an unknown vehicle segment", () => {
    expect(() => VehicleSchema.parse({ ...validVehicle, segment: "TRUCK" })).toThrow();
  });

  it("rejects a nonsensical year", () => {
    expect(() => VehicleSchema.parse({ ...validVehicle, year: 1900 })).toThrow();
  });
});
