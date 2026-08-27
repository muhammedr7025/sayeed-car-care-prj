import { describe, it, expect, beforeEach } from "vitest";
import {
  requestOtp,
  verifyOtp,
  createInMemoryOtpStore,
  type OtpStore,
  type OtpConfig,
} from "./otp";

const T0 = 1_700_000_000_000;
const MIN = 60_000;

function fixedConfig(over: Partial<OtpConfig> = {}): OtpConfig {
  let n = 0;
  return {
    ttlMs: 5 * MIN,
    maxAttempts: 3,
    maxRequestsPerWindow: 3,
    requestWindowMs: 15 * MIN,
    generateCode: () => "123456",
    generateId: () => `ch_${(n += 1)}`,
    ...over,
  };
}

describe("requestOtp", () => {
  let store: OtpStore;
  beforeEach(() => {
    store = createInMemoryOtpStore();
  });

  it("issues a challenge id, a 6-digit code and an expiry at now + ttl", async () => {
    const r = await requestOtp({ phone: "+919886100000", nowMs: T0, store, config: fixedConfig() });
    expect(r.challengeId).toBe("ch_1");
    expect(r.code).toMatch(/^\d{6}$/);
    expect(r.expiresAtMs).toBe(T0 + 5 * MIN);
  });

  it("stores the code hashed, never in plain text", async () => {
    const r = await requestOtp({ phone: "+919886100000", nowMs: T0, store, config: fixedConfig() });
    const stored = await store.get(r.challengeId);
    expect(stored?.codeHash).not.toBe("123456");
    expect(stored?.consumed).toBe(false);
  });

  it("rate-limits after maxRequestsPerWindow within the window", async () => {
    const cfg = fixedConfig();
    for (let i = 0; i < 3; i += 1) {
      await requestOtp({ phone: "+919886100000", nowMs: T0 + i, store, config: cfg });
    }
    await expect(
      requestOtp({ phone: "+919886100000", nowMs: T0 + 4, store, config: cfg })
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("does not count requests that have aged out of the window", async () => {
    const cfg = fixedConfig();
    for (let i = 0; i < 3; i += 1) {
      await requestOtp({ phone: "+919886100000", nowMs: T0 + i, store, config: cfg });
    }
    const r = await requestOtp({
      phone: "+919886100000",
      nowMs: T0 + 16 * MIN,
      store,
      config: cfg,
    });
    expect(r.challengeId).toBe("ch_4");
  });

  it("rate-limits per phone independently", async () => {
    const cfg = fixedConfig();
    for (let i = 0; i < 3; i += 1) {
      await requestOtp({ phone: "+919886100000", nowMs: T0 + i, store, config: cfg });
    }
    const other = await requestOtp({
      phone: "+919886100001",
      nowMs: T0 + 5,
      store,
      config: cfg,
    });
    expect(other.challengeId).toBeDefined();
  });
});

describe("verifyOtp", () => {
  const phone = "+919886100000";
  let store: OtpStore;
  beforeEach(() => {
    store = createInMemoryOtpStore();
  });

  const issue = (cfg = fixedConfig()) => requestOtp({ phone, nowMs: T0, store, config: cfg });

  it("returns the phone and consumes the challenge on the right code", async () => {
    const { challengeId } = await issue();
    const r = await verifyOtp({ challengeId, code: "123456", nowMs: T0 + MIN, store, config: fixedConfig() });
    expect(r.phone).toBe(phone);
    expect((await store.get(challengeId))?.consumed).toBe(true);
  });

  it("rejects a wrong code and counts the attempt", async () => {
    const { challengeId } = await issue();
    await expect(
      verifyOtp({ challengeId, code: "000000", nowMs: T0 + MIN, store, config: fixedConfig() })
    ).rejects.toMatchObject({ code: "INVALID_CODE" });
    expect((await store.get(challengeId))?.attempts).toBe(1);
  });

  it("locks out after maxAttempts incorrect codes", async () => {
    const cfg = fixedConfig({ maxAttempts: 2 });
    const { challengeId } = await issue(cfg);
    await expect(verifyOtp({ challengeId, code: "000000", nowMs: T0, store, config: cfg })).rejects.toMatchObject({ code: "INVALID_CODE" });
    await expect(verifyOtp({ challengeId, code: "000000", nowMs: T0, store, config: cfg })).rejects.toMatchObject({ code: "INVALID_CODE" });
    await expect(verifyOtp({ challengeId, code: "123456", nowMs: T0, store, config: cfg })).rejects.toMatchObject({ code: "TOO_MANY_ATTEMPTS" });
  });

  it("rejects an expired challenge before it checks attempts", async () => {
    const { challengeId } = await issue();
    await expect(
      verifyOtp({ challengeId, code: "123456", nowMs: T0 + 6 * MIN, store, config: fixedConfig() })
    ).rejects.toMatchObject({ code: "EXPIRED" });
  });

  it("rejects an unknown challenge id", async () => {
    await expect(
      verifyOtp({ challengeId: "nope", code: "123456", nowMs: T0, store, config: fixedConfig() })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a reused (already consumed) challenge", async () => {
    const { challengeId } = await issue();
    await verifyOtp({ challengeId, code: "123456", nowMs: T0, store, config: fixedConfig() });
    await expect(
      verifyOtp({ challengeId, code: "123456", nowMs: T0, store, config: fixedConfig() })
    ).rejects.toMatchObject({ code: "ALREADY_USED" });
  });
});

describe("createInMemoryOtpStore", () => {
  it("roundtrips a challenge and counts recent requests per phone", async () => {
    const store = createInMemoryOtpStore();
    await store.create({
      id: "a",
      phone: "+919886100000",
      codeHash: "h",
      createdAtMs: T0,
      expiresAtMs: T0 + 1,
      attempts: 0,
      consumed: false,
    });
    expect((await store.get("a"))?.phone).toBe("+919886100000");
    expect(await store.countSince("+919886100000", T0 - 1)).toBe(1);
    expect(await store.countSince("+919886100000", T0 + 5)).toBe(0);
    expect(await store.countSince("+910000000000", T0 - 1)).toBe(0);
  });
});
