import { describe, it, expect } from "vitest";
import { appRouter, createCallerFactory } from "./index";
import { makeTestContext } from "./testing";

const createCaller = createCallerFactory(appRouter);
const caller = createCaller(makeTestContext());

const REQUIRED = ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"] as const;

describe("appRouter", () => {
  it("health.ping responds ok", async () => {
    expect((await caller.health.ping()).ok).toBe(true);
  });

  it("pricing.quote returns a Pricing Engine breakdown with a traceId (NN #3)", async () => {
    const result = await caller.pricing.quote({
      service: {
        id: "svc",
        name: "Full Detailing",
        basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
      },
      segment: "SUV",
      addOns: [{ id: "ao", name: "Engine bay", pricePaise: 40_000 }],
    });
    expect(result.totalPaise).toBe(420_000);
    expect(result.traceId).toMatch(/^pt_/);
  });

  it("job.transition rejects ARRIVED→IN_PROGRESS without before-photos (NN #2)", async () => {
    await expect(
      caller.job.transition({
        jobId: "job_1",
        from: "ARRIVED",
        to: "IN_PROGRESS",
        guard: {
          beforePhotoAnglesCaptured: [],
          requiredBeforePhotoAngles: [...REQUIRED],
          afterPhotoAnglesCaptured: [],
          requiredAfterPhotoAngles: [],
          signedOff: false,
        },
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("job.transition allows ARRIVED→IN_PROGRESS with a complete before-photo set", async () => {
    const result = await caller.job.transition({
      jobId: "job_1",
      from: "ARRIVED",
      to: "IN_PROGRESS",
      guard: {
        beforePhotoAnglesCaptured: [...REQUIRED],
        requiredBeforePhotoAngles: [...REQUIRED],
        afterPhotoAnglesCaptured: [],
        requiredAfterPhotoAngles: [],
        signedOff: false,
      },
    });
    expect(result.status).toBe("IN_PROGRESS");
  });

  it("job.callCustomer takes only a proxy token and returns no phone number (NN #5)", async () => {
    expect(await caller.job.callCustomer({ callProxyToken: "ct_abc" })).toEqual({
      status: "ringing",
      via: "proxy",
    });
  });
});
