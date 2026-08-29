import { describe, it, expect } from "vitest";
import type { ServiceCatalogItem } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryCatalogRepo,
  createInMemorySchedulingRepo,
  type InMemorySchedulingSeed,
} from "../repos";

const createCaller = createCallerFactory(appRouter);

const service: ServiceCatalogItem = {
  id: "svc",
  name: "Express Wash",
  tier: "EXPRESS_WASH",
  description: "",
  durationMinutes: 60,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 50_000, SEDAN: 60_000, SUV: 70_000, LUXURY: 90_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const DATE = "2026-09-01";
const NOW_WEEK_BEFORE = Date.parse("2026-08-25T00:00:00+05:30");

function caller(scheduling: InMemorySchedulingSeed, nowMs = NOW_WEEK_BEFORE) {
  return createCaller(
    makeTestContext({
      now: () => nowMs,
      repos: makeTestRepos({
        catalog: createInMemoryCatalogRepo([service]),
        scheduling: createInMemorySchedulingRepo(scheduling),
      }),
    })
  );
}

describe("slots.available", () => {
  it("throws NOT_FOUND for an unknown service", async () => {
    await expect(
      caller({ activeZoneIds: ["z1"], capacityByZone: { z1: 2 } }).slots.available({
        zoneId: "z1",
        serviceId: "nope",
        date: DATE,
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns nothing for an inactive zone", async () => {
    const out = await caller({ activeZoneIds: [], capacityByZone: { z1: 5 } }).slots.available({
      zoneId: "z1",
      serviceId: "svc",
      date: DATE,
    });
    expect(out).toEqual([]);
  });

  it("returns the day's slots for an active zone with free capacity", async () => {
    const out = await caller({ activeZoneIds: ["z1"], capacityByZone: { z1: 2 } }).slots.available({
      zoneId: "z1",
      serviceId: "svc",
      date: DATE,
    });
    // 08:00–20:00 window, 60-min service, 30-min step → starts 08:00..19:00 = 23
    expect(out).toHaveLength(23);
    expect(out[0]?.startsAt).toBe("2026-09-01T08:00:00+05:30");
    expect(out.at(-1)?.startsAt).toBe("2026-09-01T19:00:00+05:30");
  });

  it("flags peak slots and mirrors surchargeApplies", async () => {
    const out = await caller({ activeZoneIds: ["z1"], capacityByZone: { z1: 2 } }).slots.available({
      zoneId: "z1",
      serviceId: "svc",
      date: DATE,
    });
    const peak = out.find((s) => s.startsAt.includes("T17:30"));
    expect(peak?.peakSlot).toBe(true);
    expect(peak?.surchargeApplies).toBe(true);
    expect(out.find((s) => s.startsAt.includes("T09:00"))?.peakSlot).toBe(false);
  });

  it("excludes a slot that would exceed zone capacity", async () => {
    const out = await caller({
      activeZoneIds: ["z1"],
      capacityByZone: { z1: 1 },
      assignments: [
        { zoneId: "z1", startsAt: "2026-09-01T09:00:00+05:30", endsAt: "2026-09-01T10:00:00+05:30" },
      ],
    }).slots.available({ zoneId: "z1", serviceId: "svc", date: DATE });
    expect(out.find((s) => s.startsAt.includes("T09:00"))).toBeUndefined();
    expect(out.find((s) => s.startsAt.includes("T08:00"))).toBeDefined();
  });

  it("excludes slots inside the minimum lead time", async () => {
    const now = Date.parse("2026-09-01T07:00:00+05:30"); // 08:00 slot is 60 min away (< 120)
    const out = await caller({ activeZoneIds: ["z1"], capacityByZone: { z1: 2 } }, now).slots.available({
      zoneId: "z1",
      serviceId: "svc",
      date: DATE,
    });
    expect(out.find((s) => s.startsAt.includes("T08:00"))).toBeUndefined();
    expect(out.find((s) => s.startsAt.includes("T09:30"))).toBeDefined(); // 150 min away
  });

  it("computes slots in a zone's own overridden UTC offset (CITY-2)", async () => {
    const out = await caller({
      activeZoneIds: ["z1"],
      capacityByZone: { z1: 2 },
      schedulingConfigByZone: { z1: { utcOffsetMinutes: 210 } }, // IST−2, hypothetical
    }).slots.available({ zoneId: "z1", serviceId: "svc", date: DATE });
    expect(out[0]?.startsAt).toBe("2026-09-01T08:00:00+03:30");
  });

  it("leaves an unrelated zone's slots on the platform default", async () => {
    const out = await caller({
      activeZoneIds: ["z1", "z2"],
      capacityByZone: { z1: 2, z2: 2 },
      schedulingConfigByZone: { z1: { utcOffsetMinutes: 210 } },
    }).slots.available({ zoneId: "z2", serviceId: "svc", date: DATE });
    expect(out[0]?.startsAt).toBe("2026-09-01T08:00:00+05:30");
  });
});
