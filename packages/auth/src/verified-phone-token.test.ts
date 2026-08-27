import { describe, it, expect } from "vitest";
import { issueVerifiedPhoneToken, verifyVerifiedPhoneToken, VerifiedPhoneTokenError } from "./verified-phone-token";

const SECRET = "test-secret";
const NOW = 1_700_000_000_000;

describe("verified phone token", () => {
  it("round-trips the phone through a freshly issued token", () => {
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });
    expect(verifyVerifiedPhoneToken(token, { secret: SECRET, nowMs: NOW })).toBe("+919886100000");
  });

  it("accepts the token up to its ttl and rejects just past it", () => {
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW, ttlMs: 60_000 });
    expect(verifyVerifiedPhoneToken(token, { secret: SECRET, nowMs: NOW + 60_000 })).toBe("+919886100000");
    expect(() => verifyVerifiedPhoneToken(token, { secret: SECRET, nowMs: NOW + 60_001 })).toThrow(
      VerifiedPhoneTokenError
    );
  });

  it("rejects a token signed with a different secret", () => {
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });
    expect(() => verifyVerifiedPhoneToken(token, { secret: "wrong-secret", nowMs: NOW })).toThrow(
      VerifiedPhoneTokenError
    );
  });

  it("rejects a tampered phone even if the rest is untouched", () => {
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const [, exp, sig] = decoded.split(".");
    const tampered = Buffer.from(`+919886199999.${exp}.${sig}`, "utf8").toString("base64url");
    expect(() => verifyVerifiedPhoneToken(tampered, { secret: SECRET, nowMs: NOW })).toThrow(
      VerifiedPhoneTokenError
    );
  });

  it("rejects a malformed token", () => {
    expect(() => verifyVerifiedPhoneToken("not-a-real-token", { secret: SECRET, nowMs: NOW })).toThrow(
      VerifiedPhoneTokenError
    );
  });

  it("defaults to a short ttl when none is given", () => {
    const token = issueVerifiedPhoneToken("+919886100000", { secret: SECRET, nowMs: NOW });
    expect(() => verifyVerifiedPhoneToken(token, { secret: SECRET, nowMs: NOW + 10 * 60_000 })).toThrow(
      VerifiedPhoneTokenError
    );
  });
});
