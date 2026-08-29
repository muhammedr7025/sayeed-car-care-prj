import { describe, it, expect } from "vitest";
import { computeNpsScore } from "./nps";

describe("computeNpsScore (NPS-1)", () => {
  it("returns a 0 score with no responses, not NaN/Infinity", () => {
    expect(computeNpsScore([])).toEqual({ promoters: 0, passives: 0, detractors: 0, npsScore: 0 });
  });

  it("scores 9-10 as promoters, 7-8 as passives, 0-6 as detractors", () => {
    const result = computeNpsScore([
      { score: 10 },
      { score: 9 },
      { score: 8 },
      { score: 7 },
      { score: 6 },
      { score: 0 },
    ]);
    expect(result.promoters).toBe(2);
    expect(result.passives).toBe(2);
    expect(result.detractors).toBe(2);
  });

  it("is 100 when every response is a promoter", () => {
    const result = computeNpsScore([{ score: 10 }, { score: 9 }, { score: 10 }]);
    expect(result.npsScore).toBe(100);
  });

  it("is -100 when every response is a detractor", () => {
    const result = computeNpsScore([{ score: 0 }, { score: 6 }]);
    expect(result.npsScore).toBe(-100);
  });

  it("is 0 when promoters and detractors exactly balance", () => {
    const result = computeNpsScore([{ score: 10 }, { score: 0 }, { score: 8 }, { score: 8 }]);
    expect(result.npsScore).toBe(0);
  });

  it("matches the textbook formula on a mixed known set", () => {
    // 10 responses: 5 promoters (50%), 2 passives (20%), 3 detractors (30%)
    // NPS = 50 - 30 = 20
    const responses = [
      ...Array(5).fill({ score: 9 }),
      ...Array(2).fill({ score: 7 }),
      ...Array(3).fill({ score: 3 }),
    ];
    const result = computeNpsScore(responses);
    expect(result).toEqual({ promoters: 5, passives: 2, detractors: 3, npsScore: 20 });
  });
});
