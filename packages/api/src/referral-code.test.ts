import { describe, it, expect } from "vitest";
import { generateReferralCode, REFERRAL_CODE_ALPHABET } from "./referral-code";

describe("generateReferralCode", () => {
  it("returns an 8-character code", () => {
    expect(generateReferralCode()).toHaveLength(8);
  });

  it("only uses the unambiguous alphabet — no 0/O/1/I/L confusion pairs", () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateReferralCode();
      for (const char of code) {
        expect(REFERRAL_CODE_ALPHABET).toContain(char);
      }
    }
    expect(REFERRAL_CODE_ALPHABET).not.toMatch(/[0O1IL]/);
  });

  it("is not the same code every call (collision-free at reasonable volume)", () => {
    const codes = new Set(Array.from({ length: 500 }, () => generateReferralCode()));
    expect(codes.size).toBe(500);
  });

  it("is deterministic given an injected random source", () => {
    const fixed = () => 0;
    expect(generateReferralCode(fixed)).toBe(generateReferralCode(fixed));
  });
});
