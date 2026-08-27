import { describe, it, expect } from "vitest";
import { formatPaiseINR, formatDurationShort } from "./format";

describe("formatPaiseINR", () => {
  it("converts paise to a rupee string with Indian grouping", () => {
    expect(formatPaiseINR(250_000)).toMatch(/^₹\s?2,500$/);
    expect(formatPaiseINR(50_000_000)).toMatch(/^₹\s?5,00,000$/);
  });

  it("rounds sub-paise input", () => {
    expect(formatPaiseINR(249_999.6)).toMatch(/2,500/);
  });
});

describe("formatDurationShort", () => {
  it("formats minutes, hours, and hours+minutes", () => {
    expect(formatDurationShort(45)).toBe("45 min");
    expect(formatDurationShort(180)).toBe("3 hr");
    expect(formatDurationShort(210)).toBe("3 hr 30 min");
    expect(formatDurationShort(0)).toBe("0 min");
  });
});
