import { describe, it, expect } from "vitest";
import { createBaseContext } from "./create-context";

describe("createBaseContext", () => {
  it("builds a context with a prisma-backed OTP store and no principal yet", () => {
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
    expect(typeof ctx.payments?.createOrder).toBe("function");
  });
});
