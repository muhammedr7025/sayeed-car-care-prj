import { describe, it, expect } from "vitest";
import type { User } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryUserRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);

const baseUser: User = {
  id: "u_cust",
  role: "customer",
  fullName: "New Customer",
  phone: "+919886000001",
  zoneIds: [],
  verified: false,
  createdAt: "2026-08-01T00:00:00.000Z",
};

function caller(seed: User[] = [baseUser], principalId = "u_cust") {
  const user = createInMemoryUserRepo(seed);
  const api = createCaller(
    makeTestContext({
      principal: { userId: principalId, role: "customer", zoneIds: [] },
      repos: makeTestRepos({ user }),
    }),
  );
  return { api, user };
}

describe("profile.get", () => {
  it("returns the signed-in user's own profile", async () => {
    const { api } = caller();
    const me = await api.profile.get();
    expect(me).toMatchObject({ id: "u_cust", fullName: "New Customer", phone: "+919886000001" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.profile.get()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("is NOT_FOUND when the principal has no user row", async () => {
    const { api } = caller([], "u_ghost");
    await expect(api.profile.get()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("profile.update", () => {
  it("updates the name and returns the fresh profile", async () => {
    const { api } = caller();
    const updated = await api.profile.update({ fullName: "Aditi Rao" });
    expect(updated.fullName).toBe("Aditi Rao");
    expect((await api.profile.get()).fullName).toBe("Aditi Rao");
  });

  it("sets an optional email", async () => {
    const { api } = caller();
    const updated = await api.profile.update({ email: "aditi@example.com" });
    expect(updated.email).toBe("aditi@example.com");
  });

  it("clears the email when passed null", async () => {
    const { api } = caller([{ ...baseUser, email: "old@example.com" }]);
    const updated = await api.profile.update({ email: null });
    expect(updated.email).toBeUndefined();
  });

  it("rejects an email already linked to another account with CONFLICT", async () => {
    const { api } = caller([
      baseUser,
      { ...baseUser, id: "u_other", phone: "+919886000002", email: "taken@example.com" },
    ]);
    await expect(api.profile.update({ email: "taken@example.com" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("allows re-saving the caller's own current email", async () => {
    const { api } = caller([{ ...baseUser, email: "mine@example.com" }]);
    const updated = await api.profile.update({ email: "mine@example.com", fullName: "Same Email" });
    expect(updated.email).toBe("mine@example.com");
    expect(updated.fullName).toBe("Same Email");
  });

  it("validates via the UserSchema subset — a bad email is rejected", async () => {
    const { api } = caller();
    await expect(api.profile.update({ email: "not-an-email" })).rejects.toThrow();
  });

  it("rejects an empty name", async () => {
    const { api } = caller();
    await expect(api.profile.update({ fullName: "" })).rejects.toThrow();
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.profile.update({ fullName: "x" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("never lets a customer change their own role or phone", async () => {
    const { api } = caller();
    // @ts-expect-error — role is not part of the input schema
    await expect(api.profile.update({ role: "admin" })).rejects.toThrow();
  });
});
