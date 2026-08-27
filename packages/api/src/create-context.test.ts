import { describe, it, expect } from "vitest";
import { createBaseContext } from "./create-context";

describe("createBaseContext", () => {
  it("builds a context with a prisma-backed OTP store and no principal when signed out", () => {
    const ctx = createBaseContext();
    expect(ctx.principal).toBeNull();
    expect(ctx.prisma).toBeTruthy();
    expect(typeof ctx.now()).toBe("number");
    expect(typeof ctx.otp?.store.get).toBe("function");
    expect(typeof ctx.otp?.sendCode).toBe("function");
    expect(typeof ctx.repos?.scheduling.zoneCapacity).toBe("function");
    expect(typeof ctx.repos?.booking.getById).toBe("function");
    expect(typeof ctx.repos?.zone.list).toBe("function");
    expect(typeof ctx.repos?.waitlist.addLead).toBe("function");
    expect(typeof ctx.repos?.society.listByZone).toBe("function");
    expect(typeof ctx.repos?.user.findByPhone).toBe("function");
    expect(typeof ctx.repos?.hub.getById).toBe("function");
    expect(typeof ctx.repos?.shift.checkIn).toBe("function");
    expect(typeof ctx.repos?.job.listQueueForWorker).toBe("function");
    expect(typeof ctx.repos?.promo.findActiveByCode).toBe("function");
    expect(typeof ctx.repos?.job.getById).toBe("function");
    expect(typeof ctx.repos?.job.setDurationMinutes).toBe("function");
    expect(typeof ctx.repos?.job.recordSignOff).toBe("function");
    expect(typeof ctx.repos?.job.getCustomerPhoneForSignOffOtp).toBe("function");
    expect(typeof ctx.repos?.photo.addPhoto).toBe("function");
    expect(typeof ctx.repos?.checklist.getTemplateForServiceItem).toBe("function");
    expect(typeof ctx.repos?.managerDashboard.getZoneDashboard).toBe("function");
    expect(typeof ctx.payments?.createOrder).toBe("function");
  });

  it("null for an explicitly signed-out session too", () => {
    expect(createBaseContext(null).principal).toBeNull();
  });

  it("populates principal from a resolved session (AUTH-3)", () => {
    const ctx = createBaseContext({ user: { id: "u1", role: "customer", zoneIds: [] } });
    expect(ctx.principal).toEqual({ userId: "u1", role: "customer", zoneIds: [] });
  });
});
