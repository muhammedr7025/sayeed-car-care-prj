import { describe, it, expect } from "vitest";
import { issueVerifiedPhoneToken, VerifiedPhoneTokenError } from "@sayyed/auth";
import type { UserRepo, User } from "@sayyed/types";
import {
  resolveManagerFromVerifiedToken,
  authorizeVerifiedPhone,
  ManagerLoginError,
} from "./verified-phone-login";

const SECRET = "test-secret";
const NOW = 1_700_000_000_000;

function makeUserRepo(seed: User[] = []): UserRepo & { created: unknown[] } {
  const byPhone = new Map(seed.map((u) => [u.phone, u]));
  const created: unknown[] = [];
  return {
    created,
    async findByPhone(phone) {
      return byPhone.get(phone) ?? null;
    },
    async findById() {
      return null;
    },
    async findByEmail() {
      return null;
    },
    async updateProfile() {
      throw new Error("unexpected: staff portals do not edit profiles here");
    },
    async createStaff() {
      throw new Error("unexpected: staff portals do not provision accounts here");
    },
    async updateRole() {
      throw new Error("unexpected: staff portals do not change roles here");
    },
    async createCustomer(input) {
      // Never expected to be called from the Manager Portal — no self-signup.
      created.push(input);
      throw new Error("unexpected: Manager Portal must never auto-create an account");
    },
  };
}

const manager: User = {
  id: "u_manager",
  role: "manager",
  fullName: "Kavya Iyer",
  phone: "+919886100000",
  zoneIds: ["zone_koramangala"],
  verified: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const customer: User = { ...manager, id: "u_cust", role: "customer", phone: "+919886199999" };

describe("resolveManagerFromVerifiedToken", () => {
  it("returns the existing manager for a verified, provisioned phone", async () => {
    const userRepo = makeUserRepo([manager]);
    const token = issueVerifiedPhoneToken(manager.phone, { secret: SECRET, nowMs: NOW });

    const resolved = await resolveManagerFromVerifiedToken(token, { secret: SECRET, nowMs: NOW, userRepo });

    expect(resolved).toEqual(manager);
    expect(userRepo.created).toEqual([]);
  });

  it("rejects a phone with no provisioned account — no self-signup", async () => {
    const userRepo = makeUserRepo([]);
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });

    await expect(
      resolveManagerFromVerifiedToken(token, { secret: SECRET, nowMs: NOW, userRepo })
    ).rejects.toThrow(ManagerLoginError);
    expect(userRepo.created).toEqual([]);
  });

  it("rejects a phone provisioned as a different role (e.g. a customer)", async () => {
    const userRepo = makeUserRepo([customer]);
    const token = issueVerifiedPhoneToken(customer.phone, { secret: SECRET, nowMs: NOW });

    await expect(
      resolveManagerFromVerifiedToken(token, { secret: SECRET, nowMs: NOW, userRepo })
    ).rejects.toThrow(ManagerLoginError);
  });

  it("propagates a VerifiedPhoneTokenError for an invalid token", async () => {
    const userRepo = makeUserRepo([manager]);
    await expect(
      resolveManagerFromVerifiedToken("not-a-real-token", { secret: SECRET, nowMs: NOW, userRepo })
    ).rejects.toThrow(VerifiedPhoneTokenError);
  });
});

describe("authorizeVerifiedPhone", () => {
  it("returns null when no verifiedToken credential is present", async () => {
    expect(await authorizeVerifiedPhone(undefined, { secret: SECRET, nowMs: NOW })).toBeNull();
  });

  it("returns null (not a crash) for an unprovisioned phone", async () => {
    const userRepo = makeUserRepo([]);
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });
    expect(await authorizeVerifiedPhone({ verifiedToken: token }, { secret: SECRET, nowMs: NOW, userRepo })).toBeNull();
  });

  it("returns the NextAuth user shape (incl. zoneIds) for a valid, provisioned manager", async () => {
    const userRepo = makeUserRepo([manager]);
    const token = issueVerifiedPhoneToken(manager.phone, { secret: SECRET, nowMs: NOW });

    const result = await authorizeVerifiedPhone({ verifiedToken: token }, { secret: SECRET, nowMs: NOW, userRepo });

    expect(result).toEqual({ id: manager.id, role: "manager", zoneIds: ["zone_koramangala"], phone: manager.phone });
  });

  it("throws when AUTH_SECRET is not configured — a misconfiguration, not a failed login", async () => {
    await expect(authorizeVerifiedPhone({ verifiedToken: "x" }, { secret: undefined })).rejects.toThrow(
      /AUTH_SECRET/
    );
  });
});
