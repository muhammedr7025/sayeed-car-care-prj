import { describe, it, expect } from "vitest";
import type { ServiceCatalogItem, AddOn } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import type { Context } from "../context";
import { createInMemoryCatalogRepo } from "../repos";
import { makeTestContext, makeTestRepos } from "../testing";

const createCaller = createCallerFactory(appRouter);

const addOn = (over: Partial<AddOn> = {}): AddOn => ({
  id: "ao_engine",
  name: "Engine bay clean",
  description: "",
  pricePaise: 40_000,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  ...over,
});

const item = (over: Partial<ServiceCatalogItem> = {}): ServiceCatalogItem => ({
  id: "svc_1",
  name: "Full Detailing",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 180,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  ...over,
});

function ctx(seed: ServiceCatalogItem[]): Context {
  return makeTestContext({ repos: makeTestRepos({ catalog: createInMemoryCatalogRepo(seed) }) });
}

describe("catalog router", () => {
  it("list returns only active items", async () => {
    const caller = createCaller(
      ctx([item({ id: "a" }), item({ id: "b", active: false }), item({ id: "c" })])
    );
    const ids = (await caller.catalog.list()).map((i) => i.id);
    expect(ids).toEqual(["a", "c"]);
  });

  it("list filters by service tier", async () => {
    const caller = createCaller(
      ctx([item({ id: "a", tier: "CERAMIC_COATING" }), item({ id: "b", tier: "EXPRESS_WASH" })])
    );
    const ids = (await caller.catalog.list({ tier: "CERAMIC_COATING" })).map((i) => i.id);
    expect(ids).toEqual(["a"]);
  });

  it("adds priceForSegment from the segment matrix when a segment is given", async () => {
    const caller = createCaller(ctx([item({ id: "a" })]));
    const [withSegment] = await caller.catalog.list({ segment: "LUXURY" });
    expect(withSegment?.priceForSegment).toBe(500_000);
    const [withoutSegment] = await caller.catalog.list();
    expect(withoutSegment?.priceForSegment).toBeNull();
  });

  it("get returns the item or NOT_FOUND", async () => {
    const caller = createCaller(ctx([item({ id: "a" })]));
    expect((await caller.catalog.get({ id: "a" })).name).toBe("Full Detailing");
    await expect(caller.catalog.get({ id: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns NOT_IMPLEMENTED without a repos bundle", async () => {
    const caller = createCaller(makeTestContext());
    await expect(caller.catalog.list()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
  });

  it("addOns returns only active add-ons", async () => {
    const caller = createCaller(
      makeTestContext({
        repos: makeTestRepos({
          catalog: createInMemoryCatalogRepo([], [addOn({ id: "a" }), addOn({ id: "b", active: false })]),
        }),
      })
    );
    expect((await caller.catalog.addOns()).map((a) => a.id)).toEqual(["a"]);
  });
});
