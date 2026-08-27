import { describe, it, expect } from "vitest";
import { principalFromSession } from "./context";

describe("principalFromSession", () => {
  it("returns null for a signed-out session", () => {
    expect(principalFromSession(null)).toBeNull();
    expect(principalFromSession(undefined)).toBeNull();
    expect(principalFromSession({ user: null })).toBeNull();
  });

  it("maps a signed-in session to a Principal, defaulting zoneIds to []", () => {
    expect(principalFromSession({ user: { id: "u1", role: "customer" } })).toEqual({
      userId: "u1",
      role: "customer",
      zoneIds: [],
    });
  });

  it("carries zoneIds through for a zone-scoped role", () => {
    expect(principalFromSession({ user: { id: "u2", role: "manager", zoneIds: ["z1", "z2"] } })).toEqual({
      userId: "u2",
      role: "manager",
      zoneIds: ["z1", "z2"],
    });
  });
});
