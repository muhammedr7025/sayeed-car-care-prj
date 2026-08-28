import { describe, it, expect } from "vitest";
import { issueVerifiedPhoneToken, VerifiedPhoneTokenError } from "@sayyed/auth";
import type { UserRepo } from "@sayyed/types";
import {
  resolveCustomerFromVerifiedToken,
  authorizeVerifiedPhone,
} from "./verified-phone-login";

const SECRET = "test-secret";
const NOW = 1_700_000_000_000;

function makeUserRepo(): UserRepo & { created: { phone: string; fullName?: string }[] } {
  const byPhone = new Map<string, ReturnType<typeof user>>();
  const created: { phone: string; fullName?: string }[] = [];
  function user(phone: string) {
    return {
      id: `u_${phone}`,
      role: "customer" as const,
      fullName: "New Customer",
      phone,
      zoneIds: [],
      verified: false,
      createdAt: "2026-08-01T00:00:00Z",
    };
  }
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
      throw new Error("unexpected: sign-in flow does not edit profiles");
    },
    async createStaff() {
      throw new Error("unexpected: sign-in flow does not provision accounts");
    },
    async updateRole() {
      throw new Error("unexpected: sign-in flow does not change roles");
    },
    async createCustomer(input) {
      created.push(input);
      const record = { ...user(input.phone), fullName: input.fullName ?? "New Customer" };
      byPhone.set(input.phone, record);
      return record;
    },
  };
}

describe("resolveCustomerFromVerifiedToken", () => {
  it("auto-provisions a customer on first verified login", async () => {
    const userRepo = makeUserRepo();
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });

    const user = await resolveCustomerFromVerifiedToken(token, { secret: SECRET, nowMs: NOW, userRepo });

    expect(user.phone).toBe("+919886100000");
    expect(user.role).toBe("customer");
    expect(userRepo.created).toEqual([{ phone: "+919886100000" }]);
  });

  it("returns the existing user without creating a duplicate", async () => {
    const userRepo = makeUserRepo();
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });
    await resolveCustomerFromVerifiedToken(token, { secret: SECRET, nowMs: NOW, userRepo });

    const second = await resolveCustomerFromVerifiedToken(token, { secret: SECRET, nowMs: NOW, userRepo });

    expect(userRepo.created).toHaveLength(1);
    expect(second.phone).toBe("+919886100000");
  });

  it("propagates a VerifiedPhoneTokenError for an invalid token", async () => {
    const userRepo = makeUserRepo();
    await expect(
      resolveCustomerFromVerifiedToken("not-a-real-token", { secret: SECRET, nowMs: NOW, userRepo })
    ).rejects.toThrow(VerifiedPhoneTokenError);
  });
});

describe("authorizeVerifiedPhone", () => {
  it("returns null when no verifiedToken credential is present", async () => {
    expect(await authorizeVerifiedPhone(undefined, { secret: SECRET, nowMs: NOW })).toBeNull();
    expect(await authorizeVerifiedPhone({}, { secret: SECRET, nowMs: NOW })).toBeNull();
  });

  it("returns null for an invalid or expired token instead of throwing", async () => {
    expect(
      await authorizeVerifiedPhone({ verifiedToken: "garbage" }, { secret: SECRET, nowMs: NOW })
    ).toBeNull();
  });

  it("returns the NextAuth user shape for a valid token, auto-provisioning the customer", async () => {
    const userRepo = makeUserRepo();
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });

    const result = await authorizeVerifiedPhone(
      { verifiedToken: token },
      { secret: SECRET, nowMs: NOW, userRepo }
    );

    expect(result).toEqual({
      id: "u_+919886100000",
      role: "customer",
      zoneIds: [],
      phone: "+919886100000",
    });
  });

  it("throws when AUTH_SECRET is not configured — a misconfiguration, not a failed login", async () => {
    await expect(authorizeVerifiedPhone({ verifiedToken: "x" }, { secret: undefined })).rejects.toThrow(
      /AUTH_SECRET/
    );
  });
});
