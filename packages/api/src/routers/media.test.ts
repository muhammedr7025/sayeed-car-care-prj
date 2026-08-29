import { describe, it, expect } from "vitest";
import type { Vehicle } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryJobRepo, createInMemoryVehicleRepo } from "../repos";
import type { MediaStorage } from "../context";

const createCaller = createCallerFactory(appRouter);

const fakeMedia: MediaStorage = {
  async createUploadUrl({ key, contentType }) {
    return { uploadUrl: `https://media.test/upload/${key}?ct=${encodeURIComponent(contentType)}` };
  },
};

const job = {
  jobId: "job_1",
  bookingId: "bk_1",
  workerId: "u_worker",
  status: "ARRIVED" as const,
  slotStartsAt: "2026-09-01T09:00:00+05:30",
  customerDisplayName: "",
  customerPhone: "",
  vehicleSegment: "SUV" as const,
  vehicleMakeModel: "",
  addressLine: "",
  addressGeo: { lat: 0, lng: 0 },
  serviceItemId: "svc",
};

const vehicle: Vehicle = {
  id: "veh_1",
  ownerId: "u_cust",
  segment: "SUV",
  make: "Toyota",
  model: "Fortuner",
  photoStorageKeys: [],
  createdAt: "2026-08-01T00:00:00Z",
};

function setup(opts: { media?: MediaStorage | null } = {}) {
  const media = "media" in opts ? opts.media! : fakeMedia;
  const repos = makeTestRepos({
    job: createInMemoryJobRepo([job]),
    vehicle: createInMemoryVehicleRepo([vehicle]),
  });
  const worker = createCaller(
    makeTestContext({ principal: { userId: "u_worker", role: "worker", zoneIds: [] }, repos, media })
  );
  const otherWorker = createCaller(
    makeTestContext({ principal: { userId: "u_other_worker", role: "worker", zoneIds: [] }, repos, media })
  );
  const customer = createCaller(
    makeTestContext({ principal: { userId: "u_cust", role: "customer", zoneIds: [] }, repos, media })
  );
  const otherCustomer = createCaller(
    makeTestContext({ principal: { userId: "u_other_cust", role: "customer", zoneIds: [] }, repos, media })
  );
  return { worker, otherWorker, customer, otherCustomer };
}

const SHA = "a".repeat(64);

describe("media.createUploadUrl", () => {
  it("is NOT_IMPLEMENTED when media storage isn't configured", async () => {
    const { worker } = setup({ media: null });
    await expect(
      worker.media.createUploadUrl({ purpose: "SELFIE", sha256: SHA, contentType: "image/jpeg" })
    ).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
  });

  describe("JOB_PHOTO", () => {
    it("derives a namespaced key and returns an upload URL for the job's own worker", async () => {
      const { worker } = setup();
      const result = await worker.media.createUploadUrl({
        purpose: "JOB_PHOTO",
        jobId: "job_1",
        kind: "BEFORE",
        angle: "FRONT",
        sha256: SHA,
        contentType: "image/jpeg",
      });
      expect(result.storageKey).toBe(`photos/job_1/BEFORE/FRONT-${SHA}`);
      expect(result.uploadUrl).toContain(result.storageKey);
    });

    it("is FORBIDDEN for a worker who isn't assigned to the job", async () => {
      const { otherWorker } = setup();
      await expect(
        otherWorker.media.createUploadUrl({
          purpose: "JOB_PHOTO",
          jobId: "job_1",
          kind: "BEFORE",
          angle: "FRONT",
          sha256: SHA,
          contentType: "image/jpeg",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("is NOT_FOUND for an unknown job", async () => {
      const { worker } = setup();
      await expect(
        worker.media.createUploadUrl({
          purpose: "JOB_PHOTO",
          jobId: "no_such_job",
          kind: "BEFORE",
          angle: "FRONT",
          sha256: SHA,
          contentType: "image/jpeg",
        })
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("is FORBIDDEN for a customer", async () => {
      const { customer } = setup();
      await expect(
        customer.media.createUploadUrl({
          purpose: "JOB_PHOTO",
          jobId: "job_1",
          kind: "BEFORE",
          angle: "FRONT",
          sha256: SHA,
          contentType: "image/jpeg",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  describe("SIGNATURE", () => {
    it("derives a namespaced key for the job's own worker", async () => {
      const { worker } = setup();
      const result = await worker.media.createUploadUrl({
        purpose: "SIGNATURE",
        jobId: "job_1",
        sha256: SHA,
        contentType: "image/png",
      });
      expect(result.storageKey).toBe(`signatures/job_1-${SHA}`);
    });

    it("is FORBIDDEN for a worker who isn't assigned to the job", async () => {
      const { otherWorker } = setup();
      await expect(
        otherWorker.media.createUploadUrl({ purpose: "SIGNATURE", jobId: "job_1", sha256: SHA, contentType: "image/png" })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  describe("SELFIE", () => {
    it("derives a key namespaced to the calling worker", async () => {
      const { worker } = setup();
      const result = await worker.media.createUploadUrl({ purpose: "SELFIE", sha256: SHA, contentType: "image/jpeg" });
      expect(result.storageKey).toBe(`selfies/u_worker-${SHA}`);
    });

    it("is FORBIDDEN for a customer", async () => {
      const { customer } = setup();
      await expect(
        customer.media.createUploadUrl({ purpose: "SELFIE", sha256: SHA, contentType: "image/jpeg" })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  describe("VEHICLE_PHOTO", () => {
    it("derives a namespaced key for the vehicle's own owner", async () => {
      const { customer } = setup();
      const result = await customer.media.createUploadUrl({
        purpose: "VEHICLE_PHOTO",
        vehicleId: "veh_1",
        sha256: SHA,
        contentType: "image/jpeg",
      });
      expect(result.storageKey).toBe(`vehicles/veh_1/${SHA}`);
    });

    it("is FORBIDDEN for a different customer", async () => {
      const { otherCustomer } = setup();
      await expect(
        otherCustomer.media.createUploadUrl({
          purpose: "VEHICLE_PHOTO",
          vehicleId: "veh_1",
          sha256: SHA,
          contentType: "image/jpeg",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("is NOT_FOUND for an unknown vehicle", async () => {
      const { customer } = setup();
      await expect(
        customer.media.createUploadUrl({
          purpose: "VEHICLE_PHOTO",
          vehicleId: "no_such_vehicle",
          sha256: SHA,
          contentType: "image/jpeg",
        })
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });
});
