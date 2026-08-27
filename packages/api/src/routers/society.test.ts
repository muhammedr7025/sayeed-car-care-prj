import { describe, it, expect } from "vitest";
import type { Society } from "@sayyed/types";
import { assertNoRawCustomerPhone } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemorySocietyRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);

const society = (over: Partial<Society> = {}): Society => ({
  id: "soc_1",
  name: "Prestige Lakeside Habitat",
  zoneId: "z1",
  line: "Prestige Lakeside Habitat, Varthur Road",
  pincode: "560103",
  geo: { lat: 12.9716, lng: 77.5946 },
  gateContactName: "Security Desk",
  gateContactProxyToken: "ct_gate_1",
  createdAt: "2026-08-01T00:00:00Z",
  ...over,
});

function caller(seed: Society[]) {
  return createCaller(makeTestContext({ repos: makeTestRepos({ society: createInMemorySocietyRepo(seed) }) }));
}

describe("society.list", () => {
  it("returns only societies in the requested zone", async () => {
    const out = await caller([society({ id: "a", zoneId: "z1" }), society({ id: "b", zoneId: "z2" })]).society.list({
      zoneId: "z1",
    });
    expect(out.map((s) => s.id)).toEqual(["a"]);
  });

  it("returns an empty list for a zone with no onboarded societies", async () => {
    expect(await caller([]).society.list({ zoneId: "z9" })).toEqual([]);
  });

  it("never exposes a raw customer phone number (non-negotiable #5)", async () => {
    const out = await caller([society()]).society.list({ zoneId: "z1" });
    expect(() => assertNoRawCustomerPhone(out)).not.toThrow();
  });

  it("the contract test actually catches a regression that leaks a raw phone", async () => {
    // Simulates a future bug — e.g. someone adds a raw contact field to the
    // repo mapping without going through the proxy-token design.
    const leaky = [{ ...society(), gateContactPhone: "+919886124821" }] as unknown as Society[];
    const out = await caller(leaky).society.list({ zoneId: "z1" });
    expect(() => assertNoRawCustomerPhone(out)).toThrow(/phone/i);
  });
});

describe("society.search", () => {
  it("matches by a case-insensitive substring of the name", async () => {
    const out = await caller([
      society({ id: "a", name: "Prestige Lakeside Habitat" }),
      society({ id: "b", name: "Sobha Dream Acres" }),
    ]).society.search({ query: "prestige" });
    expect(out.map((s) => s.id)).toEqual(["a"]);
  });

  it("returns an empty list with no match", async () => {
    expect(await caller([society()]).society.search({ query: "nowhere" })).toEqual([]);
  });

  it("never exposes a raw customer phone number (non-negotiable #5)", async () => {
    const out = await caller([society()]).society.search({ query: "prestige" });
    expect(() => assertNoRawCustomerPhone(out)).not.toThrow();
  });
});

describe("society.getById", () => {
  it("returns the society's own address (line/pincode/geo)", async () => {
    const out = await caller([society()]).society.getById({ id: "soc_1" });
    expect(out).toMatchObject({ line: "Prestige Lakeside Habitat, Varthur Road", pincode: "560103" });
  });

  it("is NOT_FOUND for an unknown id", async () => {
    await expect(caller([]).society.getById({ id: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
