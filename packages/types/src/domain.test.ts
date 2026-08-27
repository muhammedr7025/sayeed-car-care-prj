import { describe, it, expect } from "vitest";
import {
  VEHICLE_SEGMENTS,
  JOB_STATUSES,
  REQUIRED_BEFORE_PHOTO_ANGLES,
  BEFORE_PHOTO_ANGLES,
} from "./domain";

describe("domain vocabulary", () => {
  it("defines the four pricing segments from PRD §6", () => {
    expect([...VEHICLE_SEGMENTS]).toEqual(["HATCHBACK", "SEDAN", "SUV", "LUXURY"]);
  });

  it("orders the status stepper so ARRIVED precedes IN_PROGRESS (before-photo gate lives between them)", () => {
    expect(JOB_STATUSES.indexOf("ARRIVED")).toBeLessThan(JOB_STATUSES.indexOf("IN_PROGRESS"));
  });

  it("requires at least the four exterior sides plus one interior angle before work can start", () => {
    for (const angle of REQUIRED_BEFORE_PHOTO_ANGLES) {
      expect(BEFORE_PHOTO_ANGLES).toContain(angle);
    }
    expect(REQUIRED_BEFORE_PHOTO_ANGLES.length).toBeGreaterThanOrEqual(5);
  });
});
