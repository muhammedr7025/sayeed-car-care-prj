import { describe, it, expect } from "vitest";
import { assertNoRawCustomerPhone } from "@sayyed/types";
import type { JobQueueEntry } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryJobRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const WORKER = "u_worker";
const NOW = Date.parse("2026-08-27T04:00:00Z"); // ~09:30 IST

const entry = (over: Partial<JobQueueEntry> = {}): JobQueueEntry => ({
  jobId: "job_1",
  bookingId: "bk_1",
  workerId: WORKER,
  status: "ASSIGNED",
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  customerDisplayName: "Priya Sharma",
  customerPhone: "+919886124821",
  vehicleSegment: "SUV",
  vehicleMakeModel: "Toyota Fortuner",
  vehiclePlate: "KA01AB1234",
  addressLine: "Prestige Lakeside Habitat, Tower 4",
  addressGeo: { lat: 12.9716, lng: 77.5946 },
  ...over,
});

function caller(entries: JobQueueEntry[], role: "worker" | "customer" = "worker") {
  return createCaller(
    makeTestContext({
      principal: { userId: WORKER, role, zoneIds: [] },
      repos: makeTestRepos({ job: createInMemoryJobRepo(entries) }),
      now: () => NOW,
    })
  );
}

describe("job.queue", () => {
  it("returns a masked WorkerJobCard for each job — never a raw phone (non-negotiable #5)", async () => {
    const [card] = await caller([entry()]).job.queue({});

    expect(card).toBeTruthy();
    expect(card?.customer.displayName).toBe("Priya S.");
    expect(card?.customer.maskedPhone).toBe("•••• •• 4821");
    expect(card?.customer.callProxyToken).toBeTruthy();
    expect(card?.vehicle.plateMasked).not.toContain("01AB");
    expect(card?.mapDeepLink).toContain("12.9716");
    expect(() => assertNoRawCustomerPhone(card)).not.toThrow();
  });

  it("the contract test actually catches a regression that leaks a raw phone", async () => {
    const [card] = await caller([entry()]).job.queue({});
    const leaked = { ...card, customer: { ...card?.customer, phone: "+919886124821" } };
    expect(() => assertNoRawCustomerPhone(leaked)).toThrow(/phone/i);
  });

  it("only returns jobs assigned to the calling worker", async () => {
    const cards = await caller([entry({ jobId: "job_1" }), entry({ jobId: "job_2", workerId: "u_other" })]).job.queue(
      {}
    );
    expect(cards.map((c) => c.jobId)).toEqual(["job_1"]);
  });

  it("only returns jobs whose slot falls on the requested (or today's) date", async () => {
    const cards = await caller([
      entry({ jobId: "yesterday", slotStartsAt: "2026-08-26T09:00:00+05:30" }),
      entry({ jobId: "today", slotStartsAt: "2026-08-27T09:00:00+05:30" }),
      entry({ jobId: "tomorrow", slotStartsAt: "2026-08-28T09:00:00+05:30" }),
    ]).job.queue({});
    expect(cards.map((c) => c.jobId)).toEqual(["today"]);
  });

  it("sequences by slot start time (MVP proxy for route order)", async () => {
    const cards = await caller([
      entry({ jobId: "later", slotStartsAt: "2026-08-27T14:00:00+05:30" }),
      entry({ jobId: "earlier", slotStartsAt: "2026-08-27T09:00:00+05:30" }),
    ]).job.queue({});
    expect(cards.map((c) => c.jobId)).toEqual(["earlier", "later"]);
  });

  it("is FORBIDDEN for a non-worker principal", async () => {
    await expect(caller([entry()], "customer").job.queue({})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.queue({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
