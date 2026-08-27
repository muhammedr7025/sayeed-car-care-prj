import { describe, it, expect } from "vitest";
import {
  ADMIN_PROVISIONED_ROLES,
  SELF_SIGNUP_ROLES,
  AccessDeniedError,
  assertZoneAccess,
  assertSelfSignupAllowed,
  assertRole,
  canAccessZone,
  canSelfSignup,
  type Principal,
} from "./rbac";

const mgr = (zoneIds: string[]): Principal => ({ userId: "u_mgr", role: "manager", zoneIds });
const admin: Principal = { userId: "u_adm", role: "admin", zoneIds: [] };
const superAdmin: Principal = { userId: "u_su", role: "super_admin", zoneIds: [] };
const customer: Principal = { userId: "u_cus", role: "customer", zoneIds: [] };
const worker: Principal = { userId: "u_wk", role: "worker", zoneIds: [] };

describe("RBAC — role classification", () => {
  it("classifies exactly customer as self-signup, the rest as admin-provisioned", () => {
    expect([...SELF_SIGNUP_ROLES]).toEqual(["customer"]);
    expect([...ADMIN_PROVISIONED_ROLES]).toEqual(["worker", "manager", "admin", "super_admin"]);
  });
});

describe("RBAC — zone access", () => {
  it("lets a manager act within a zone in their zoneIds", () => {
    expect(canAccessZone(mgr(["z1", "z2"]), "z1")).toBe(true);
    expect(() => assertZoneAccess(mgr(["z1"]), "z1")).not.toThrow();
  });

  it("denies a manager a zone not in their zoneIds", () => {
    expect(canAccessZone(mgr(["z1"]), "z2")).toBe(false);
    try {
      assertZoneAccess(mgr(["z1"]), "z2");
      throw new Error("expected assertZoneAccess to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(AccessDeniedError);
      expect((err as AccessDeniedError).code).toBe("ZONE_FORBIDDEN");
    }
  });

  it("does not zone-scope admin or super_admin", () => {
    expect(canAccessZone(admin, "z-any")).toBe(true);
    expect(canAccessZone(superAdmin, "z-any")).toBe(true);
    expect(() => assertZoneAccess(admin, "z-any")).not.toThrow();
  });

  it("gives customer and worker no zone authority", () => {
    expect(canAccessZone(customer, "z1")).toBe(false);
    expect(canAccessZone(worker, "z1")).toBe(false);
    expect(() => assertZoneAccess(worker, "z1")).toThrow(AccessDeniedError);
  });
});

describe("RBAC — role guard", () => {
  it("passes when the principal already has the required role", () => {
    expect(() => assertRole(worker, "worker")).not.toThrow();
  });

  it("throws ROLE_FORBIDDEN for any other role", () => {
    try {
      assertRole(customer, "worker");
      throw new Error("expected assertRole to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(AccessDeniedError);
      expect((err as AccessDeniedError).code).toBe("ROLE_FORBIDDEN");
    }
  });
});

describe("RBAC — self-signup", () => {
  it("allows customer to self-register", () => {
    expect(canSelfSignup("customer")).toBe(true);
    expect(() => assertSelfSignupAllowed("customer")).not.toThrow();
  });

  it("blocks worker / manager / admin / super_admin from self-registering", () => {
    for (const role of ["worker", "manager", "admin", "super_admin"] as const) {
      expect(canSelfSignup(role)).toBe(false);
      try {
        assertSelfSignupAllowed(role);
        throw new Error("expected assertSelfSignupAllowed to throw");
      } catch (err) {
        expect(err).toBeInstanceOf(AccessDeniedError);
        expect((err as AccessDeniedError).code).toBe("SELF_SIGNUP_FORBIDDEN");
      }
    }
  });
});
