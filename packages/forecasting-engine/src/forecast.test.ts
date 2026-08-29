import { describe, it, expect } from "vitest";
import { forecastDemand, addDays } from "./forecast";

describe("addDays", () => {
  it("adds and subtracts days across month/year boundaries", () => {
    expect(addDays("2026-08-30", 3)).toBe("2026-09-02");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });
});

describe("forecastDemand (FCT-1)", () => {
  it("forecasts zero for every horizon day with no history", () => {
    const result = forecastDemand([], { fromDate: "2026-08-28", horizonDays: 3 });
    expect(result).toEqual([
      { date: "2026-08-29", forecastCount: 0 },
      { date: "2026-08-30", forecastCount: 0 },
      { date: "2026-08-31", forecastCount: 0 },
    ]);
  });

  it("returns exactly horizonDays points, one per day after fromDate", () => {
    const result = forecastDemand([], { fromDate: "2026-08-28", horizonDays: 5 });
    expect(result).toHaveLength(5);
    expect(result[0]?.date).toBe("2026-08-29");
    expect(result[4]?.date).toBe("2026-09-02"); // crosses a month boundary
  });

  it("forecasts a flat history forward unchanged", () => {
    const history = Array.from({ length: 7 }, (_, i) => ({
      date: `2026-08-${String(21 + i).padStart(2, "0")}`,
      bookingCount: 10,
    }));
    const result = forecastDemand(history, { fromDate: "2026-08-27", horizonDays: 3 });
    expect(result.every((p) => p.forecastCount === 10)).toBe(true);
  });

  it("averages over whatever history exists when there are fewer points than the window", () => {
    // Only 2 days of history, default 7-day window — averages just those 2.
    const history = [
      { date: "2026-08-27", bookingCount: 4 },
      { date: "2026-08-28", bookingCount: 6 },
    ];
    const result = forecastDemand(history, { fromDate: "2026-08-28", horizonDays: 1 });
    expect(result).toEqual([{ date: "2026-08-29", forecastCount: 5 }]);
  });

  it("only averages the trailing windowDays, ignoring older history", () => {
    const history = [
      { date: "2026-08-01", bookingCount: 100 }, // outside a 3-day window
      { date: "2026-08-26", bookingCount: 2 },
      { date: "2026-08-27", bookingCount: 4 },
      { date: "2026-08-28", bookingCount: 6 },
    ];
    const result = forecastDemand(history, { fromDate: "2026-08-28", horizonDays: 1, windowDays: 3 });
    expect(result).toEqual([{ date: "2026-08-29", forecastCount: 4 }]);
  });
});
