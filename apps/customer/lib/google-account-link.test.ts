import { describe, it, expect, vi } from "vitest";
import type { User, UserRepo } from "@sayyed/types";
import { resolveGoogleAccountLink } from "./google-account-link";

const customer: User = {
  id: "u_cust",
  role: "customer",
  fullName: "Aditi Rao",
  phone: "+919886100000",
  email: "aditi@example.com",
  zoneIds: [],
  verified: false,
  createdAt: "2026-08-01T00:00:00Z",
};

function makeUserRepo(seed: User[] = []): UserRepo {
  return {
    async findByPhone(phone: string) {
      return seed.find((u) => u.phone === phone) ?? null;
    },
    async findById(id: string) {
      return seed.find((u) => u.id === id) ?? null;
    },
    async findByEmail(email: string) {
      return seed.find((u) => u.email === email) ?? null;
    },
    async updateProfile(): Promise<User> {
      throw new Error("not used in this test");
    },
    createCustomer: vi.fn(),
    createStaff: vi.fn(),
    updateRole: vi.fn(),
  } as unknown as UserRepo;
}

describe("resolveGoogleAccountLink", () => {
  it("links to the existing customer matched by verified email", async () => {
    const userRepo = makeUserRepo([customer]);
    const linked = await resolveGoogleAccountLink({ email: "aditi@example.com", email_verified: true }, { userRepo });
    expect(linked).toEqual({ id: "u_cust", role: "customer", zoneIds: [], phone: "+919886100000" });
  });

  it("denies sign-in when Google's email is not marked verified", async () => {
    const userRepo = makeUserRepo([customer]);
    const linked = await resolveGoogleAccountLink({ email: "aditi@example.com", email_verified: false }, { userRepo });
    expect(linked).toBeNull();
  });

  it("denies sign-in when no account matches that email — never creates one", async () => {
    const userRepo = makeUserRepo([]);
    const linked = await resolveGoogleAccountLink({ email: "nobody@example.com", email_verified: true }, { userRepo });
    expect(linked).toBeNull();
    expect(userRepo.createCustomer).not.toHaveBeenCalled();
  });

  it("denies sign-in for a staff account even if the email matches", async () => {
    const staff: User = { ...customer, id: "u_mgr", role: "manager" };
    const userRepo = makeUserRepo([staff]);
    const linked = await resolveGoogleAccountLink({ email: "aditi@example.com", email_verified: true }, { userRepo });
    expect(linked).toBeNull();
  });

  it("denies sign-in when Google returns no email at all", async () => {
    const userRepo = makeUserRepo([customer]);
    const linked = await resolveGoogleAccountLink({ email_verified: true }, { userRepo });
    expect(linked).toBeNull();
  });

  it("denies sign-in when the profile itself is missing", async () => {
    const userRepo = makeUserRepo([customer]);
    expect(await resolveGoogleAccountLink(undefined, { userRepo })).toBeNull();
    expect(await resolveGoogleAccountLink(null, { userRepo })).toBeNull();
  });
});
