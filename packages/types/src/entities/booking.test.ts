import { describe, it, expect } from "vitest";
import {
  BookingSchema,
  JobSchema,
  PhotoAssetSchema,
  AdditionalWorkRequestSchema,
  ChecklistTemplateSchema,
} from "./booking";

describe("BookingSchema", () => {
  const valid = {
    id: "bk_1",
    customerId: "u_1",
    vehicleId: "v_1",
    addressId: "a_1",
    serviceItemId: "svc_1",
    slotStartsAt: "2026-09-01T09:00:00+05:30",
    slotEndsAt: "2026-09-01T12:00:00+05:30",
    status: "CONFIRMED",
    priceTraceId: "trace_abc",
    totalPaise: 300000,
    createdAt: "2026-08-20T10:00:00+05:30",
  };

  it("accepts a valid booking and defaults addOnIds", () => {
    expect(BookingSchema.parse(valid).addOnIds).toEqual([]);
  });

  it("requires a priceTraceId (every total traces to the Pricing Engine)", () => {
    const { priceTraceId: _omit, ...noTrace } = valid;
    expect(() => BookingSchema.parse(noTrace)).toThrow();
  });

  it("rejects a slot that ends before it starts", () => {
    expect(() =>
      BookingSchema.parse({ ...valid, slotEndsAt: "2026-09-01T08:00:00+05:30" })
    ).toThrow(/slotEndsAt must be after/);
  });
});

describe("JobSchema", () => {
  it("defaults workerId to null and photo arrays to empty", () => {
    const job = JobSchema.parse({ id: "job_1", bookingId: "bk_1", status: "ASSIGNED" });
    expect(job.workerId).toBeNull();
    expect(job.beforePhotoIds).toEqual([]);
  });
});

describe("PhotoAssetSchema", () => {
  const valid = {
    id: "ph_1",
    jobId: "job_1",
    kind: "BEFORE",
    angle: "FRONT",
    storageKey: "jobs/job_1/before/front.jpg",
    sha256: "a".repeat(64),
    capturedAt: "2026-09-01T09:15:00+05:30",
  };

  it("accepts a valid before-photo", () => {
    expect(PhotoAssetSchema.parse(valid).kind).toBe("BEFORE");
  });

  it("rejects a sha256 that is not 64 hex chars (idempotency key must be well-formed)", () => {
    expect(() => PhotoAssetSchema.parse({ ...valid, sha256: "deadbeef" })).toThrow();
  });
});

describe("AdditionalWorkRequestSchema", () => {
  it("rejects a request with neither a catalog item nor a description", () => {
    expect(() =>
      AdditionalWorkRequestSchema.parse({
        id: "awr_1",
        jobId: "job_1",
        quotedPricePaise: 50000,
        status: "PENDING",
        expiresAt: "2026-09-01T10:00:00+05:30",
      })
    ).toThrow();
  });
});

describe("ChecklistTemplateSchema", () => {
  it("requires at least one step and defaults version=1", () => {
    const t = ChecklistTemplateSchema.parse({
      id: "ct_1",
      serviceItemId: "svc_1",
      steps: [{ key: "ext_wash", label: "Exterior wash" }],
    });
    expect(t.version).toBe(1);
    expect(t.steps[0]?.required).toBe(true);
  });
});
