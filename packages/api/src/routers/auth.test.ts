import { describe, it, expect } from "vitest";
import { createInMemoryOtpStore, type OtpConfig } from "@sayyed/auth";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext } from "../testing";

const createCaller = createCallerFactory(appRouter);

function makeCtx(configOverride: OtpConfig = {}, authSecret?: string) {
  let idN = 0;
  const sent: Array<{ phone: string; code: string }> = [];
  const context = makeTestContext({
    otp: {
      store: createInMemoryOtpStore(),
      now: () => 1_700_000_000_000,
      sendCode: (phone, code) => {
        sent.push({ phone, code });
      },
      config: {
        generateCode: () => "123456",
        generateId: () => `ch_${(idN += 1)}`,
        ...configOverride,
      },
      ...(authSecret ? { authSecret } : {}),
    },
  });
  return { context, sent };
}

describe("auth router", () => {
  it("requestOtp delivers the code out-of-band and never returns it", async () => {
    const { context, sent } = makeCtx();
    const r = await createCaller(context).auth.requestOtp({ phone: "+919886100000" });
    expect(r).toEqual({ challengeId: "ch_1", expiresAtMs: expect.any(Number) });
    expect(r).not.toHaveProperty("code");
    expect(sent).toEqual([{ phone: "+919886100000", code: "123456" }]);
  });

  it("requestOtp rejects a non-E.164 phone at the boundary", async () => {
    await expect(
      createCaller(makeCtx().context).auth.requestOtp({ phone: "9886100000" })
    ).rejects.toThrow();
  });

  it("verifyOtp confirms the phone on the correct code", async () => {
    const caller = createCaller(makeCtx().context);
    const { challengeId } = await caller.auth.requestOtp({ phone: "+919886100000" });
    expect(await caller.auth.verifyOtp({ challengeId, code: "123456" })).toEqual({
      phone: "+919886100000",
      verified: true,
    });
  });

  it("verifyOtp mints a verifiedToken when the context has an authSecret (AUTH-3)", async () => {
    const { context } = makeCtx({}, "test-secret");
    const caller = createCaller(context);
    const { challengeId } = await caller.auth.requestOtp({ phone: "+919886100000" });
    const result = await caller.auth.verifyOtp({ challengeId, code: "123456" });
    expect(result.verified).toBe(true);
    expect(typeof result.verifiedToken).toBe("string");
    expect((result.verifiedToken ?? "").length).toBeGreaterThan(0);
  });

  it("verifyOtp omits verifiedToken when no authSecret is configured", async () => {
    const caller = createCaller(makeCtx().context);
    const { challengeId } = await caller.auth.requestOtp({ phone: "+919886100000" });
    const result = await caller.auth.verifyOtp({ challengeId, code: "123456" });
    expect(result).not.toHaveProperty("verifiedToken");
  });

  it("verifyOtp maps a wrong code to BAD_REQUEST / INVALID_CODE", async () => {
    const caller = createCaller(makeCtx().context);
    const { challengeId } = await caller.auth.requestOtp({ phone: "+919886100000" });
    await expect(caller.auth.verifyOtp({ challengeId, code: "000000" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("INVALID_CODE"),
    });
  });

  it("requestOtp maps rate-limiting to TOO_MANY_REQUESTS", async () => {
    const caller = createCaller(makeCtx({ maxRequestsPerWindow: 2 }).context);
    await caller.auth.requestOtp({ phone: "+919886100000" });
    await caller.auth.requestOtp({ phone: "+919886100000" });
    await expect(caller.auth.requestOtp({ phone: "+919886100000" })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  it("returns NOT_IMPLEMENTED when OTP services are not configured", async () => {
    const caller = createCaller(makeTestContext());
    await expect(caller.auth.requestOtp({ phone: "+919886100000" })).rejects.toMatchObject({
      code: "NOT_IMPLEMENTED",
    });
  });
});
