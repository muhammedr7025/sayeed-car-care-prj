import { describe, it, expect } from "vitest";
import { splitGst } from "./gst";

describe("splitGst — intra-state (CGST + SGST)", () => {
  it("splits an 18% rate evenly into 9% CGST + 9% SGST", () => {
    expect(splitGst(100_000, 18, false)).toEqual({ cgstPaise: 9_000, sgstPaise: 9_000, igstPaise: 0 });
  });

  it("splits a 5% rate into 2.5% + 2.5%", () => {
    expect(splitGst(200_000, 5, false)).toEqual({ cgstPaise: 5_000, sgstPaise: 5_000, igstPaise: 0 });
  });

  it("splits the maximum 28% rate", () => {
    expect(splitGst(100_000, 28, false)).toEqual({ cgstPaise: 14_000, sgstPaise: 14_000, igstPaise: 0 });
  });

  it("is zero-tax for an exempt (0%) line", () => {
    expect(splitGst(100_000, 0, false)).toEqual({ cgstPaise: 0, sgstPaise: 0, igstPaise: 0 });
  });

  it("rounds each half to the nearest paise, keeping CGST and SGST equal", () => {
    // 9% of 100,001 paise = 9,000.09 -> rounds to 9,000.
    const result = splitGst(100_001, 18, false);
    expect(result.cgstPaise).toBe(result.sgstPaise);
    expect(result).toEqual({ cgstPaise: 9_000, sgstPaise: 9_000, igstPaise: 0 });
  });

  it("rounds half-paise up", () => {
    // 9% of 100,050 paise = 9,004.5 -> rounds to 9,005.
    expect(splitGst(100_050, 18, false)).toEqual({ cgstPaise: 9_005, sgstPaise: 9_005, igstPaise: 0 });
  });
});

describe("splitGst — inter-state (IGST)", () => {
  it("charges the full rate as IGST, no CGST/SGST", () => {
    expect(splitGst(100_000, 18, true)).toEqual({ cgstPaise: 0, sgstPaise: 0, igstPaise: 18_000 });
  });

  it("rounds IGST to the nearest paise", () => {
    // 18% of 100,001 = 18,000.18 -> rounds to 18,000.
    expect(splitGst(100_001, 18, true)).toEqual({ cgstPaise: 0, sgstPaise: 0, igstPaise: 18_000 });
  });

  it("is zero-tax for an exempt (0%) line", () => {
    expect(splitGst(100_000, 0, true)).toEqual({ cgstPaise: 0, sgstPaise: 0, igstPaise: 0 });
  });
});
