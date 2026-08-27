import { describe, it, expect } from "vitest";
import { ShiftCheckInSchema } from "./shift";

const valid = {
  id: "shift_1",
  workerId: "u_worker",
  hubId: "hub_1",
  checkedInAt: "2026-08-27T05:30:00Z",
  geo: { lat: 12.97, lng: 77.59 },
  selfieStorageKey: "selfies/shift_1.jpg",
  createdAt: "2026-08-27T05:30:00Z",
};

describe("ShiftCheckInSchema", () => {
  it("accepts a well-formed check-in", () => {
    expect(ShiftCheckInSchema.parse(valid)).toEqual(valid);
  });

  it("rejects an empty selfie storage key", () => {
    expect(() => ShiftCheckInSchema.parse({ ...valid, selfieStorageKey: "" })).toThrow();
  });

  it("rejects a malformed geo point", () => {
    expect(() => ShiftCheckInSchema.parse({ ...valid, geo: { lat: 200, lng: 77.59 } })).toThrow();
  });

  it("checkedOutAt is optional — unset while the shift is open", () => {
    expect(ShiftCheckInSchema.parse(valid).checkedOutAt).toBeUndefined();
  });

  it("accepts a closed shift with checkedOutAt set", () => {
    const closed = { ...valid, checkedOutAt: "2026-08-27T13:30:00Z" };
    expect(ShiftCheckInSchema.parse(closed).checkedOutAt).toBe("2026-08-27T13:30:00Z");
  });
});
