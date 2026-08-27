import { describe, it, expect } from "vitest";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryHubRepo, createInMemoryShiftRepo } from "../repos";
import type { HubLocation } from "@sayyed/types";

const createCaller = createCallerFactory(appRouter);
const WORKER = "u_worker";

const hub: HubLocation = { id: "hub_1", geo: { lat: 12.9716, lng: 77.5946 } };

function caller(opts: { role?: "worker" | "customer"; hubs?: HubLocation[] } = {}) {
  const shift = createInMemoryShiftRepo();
  const api = createCaller(
    makeTestContext({
      principal: { userId: WORKER, role: opts.role ?? "worker", zoneIds: [] },
      repos: makeTestRepos({
        hub: createInMemoryHubRepo(opts.hubs ?? [hub]),
        shift,
      }),
    })
  );
  return { api, shift };
}

describe("shift.checkIn", () => {
  it("records a check-in when the worker is within the hub's geofence", async () => {
    const { api, shift } = caller();
    const result = await api.shift.checkIn({
      hubId: "hub_1",
      geo: { lat: 12.9718, lng: 77.5948 }, // a few metres from the hub
      selfieStorageKey: "selfies/s1.jpg",
    });

    expect(result.workerId).toBe(WORKER);
    expect(result.hubId).toBe("hub_1");
    expect(shift.checkIns).toHaveLength(1);
  });

  it("rejects a check-in outside the hub's geofence", async () => {
    const { api } = caller();
    await expect(
      api.shift.checkIn({
        hubId: "hub_1",
        geo: { lat: 13.5, lng: 78.5 }, // far away
        selfieStorageKey: "selfies/s1.jpg",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is NOT_FOUND for an unknown hub", async () => {
    const { api } = caller({ hubs: [] });
    await expect(
      api.shift.checkIn({ hubId: "hub_1", geo: hub.geo, selfieStorageKey: "s.jpg" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("requires a selfie storage key", async () => {
    const { api } = caller();
    await expect(
      api.shift.checkIn({ hubId: "hub_1", geo: hub.geo, selfieStorageKey: "" })
    ).rejects.toThrow();
  });

  it("is FORBIDDEN for a non-worker principal", async () => {
    const { api } = caller({ role: "customer" });
    await expect(
      api.shift.checkIn({ hubId: "hub_1", geo: hub.geo, selfieStorageKey: "s.jpg" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(
      anon.shift.checkIn({ hubId: "hub_1", geo: hub.geo, selfieStorageKey: "s.jpg" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
