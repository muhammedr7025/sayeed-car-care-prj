import { describe, it, expect } from "vitest";
import {
  ALLOWED_TRANSITIONS,
  assertTransitionAllowed,
  canTransition,
  missingBeforePhotoAngles,
  missingAfterPhotoAngles,
  JobTransitionError,
  type JobGuardContext,
} from "./job-state-machine";
import { REQUIRED_BEFORE_PHOTO_ANGLES, REQUIRED_AFTER_PHOTO_ANGLES } from "@sayyed/types";

const complete: JobGuardContext = {
  beforePhotoAnglesCaptured: [...REQUIRED_BEFORE_PHOTO_ANGLES],
  requiredBeforePhotoAngles: REQUIRED_BEFORE_PHOTO_ANGLES,
  afterPhotoAnglesCaptured: [...REQUIRED_AFTER_PHOTO_ANGLES],
  requiredAfterPhotoAngles: REQUIRED_AFTER_PHOTO_ANGLES,
  signedOff: true,
};
const incomplete: JobGuardContext = {
  beforePhotoAnglesCaptured: ["FRONT", "REAR"],
  requiredBeforePhotoAngles: REQUIRED_BEFORE_PHOTO_ANGLES,
  afterPhotoAnglesCaptured: [...REQUIRED_AFTER_PHOTO_ANGLES],
  requiredAfterPhotoAngles: REQUIRED_AFTER_PHOTO_ANGLES,
  signedOff: true,
};

describe("job state machine — transition table", () => {
  it("declares no legal path from ARRIVED that skips IN_PROGRESS", () => {
    expect([...ALLOWED_TRANSITIONS.ARRIVED]).toEqual(["IN_PROGRESS"]);
  });

  it("treats COMPLETED as terminal", () => {
    expect([...ALLOWED_TRANSITIONS.COMPLETED]).toEqual([]);
    expect(canTransition("COMPLETED", "IN_PROGRESS")).toBe(false);
  });

  it("rejects EN_ROUTE → IN_PROGRESS (skipping ARRIVED) as an illegal transition", () => {
    expect(canTransition("EN_ROUTE", "IN_PROGRESS")).toBe(false);
    try {
      assertTransitionAllowed("EN_ROUTE", "IN_PROGRESS", complete);
      throw new Error("expected assertTransitionAllowed to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(JobTransitionError);
      const e = err as JobTransitionError;
      expect(e.code).toBe("ILLEGAL_TRANSITION");
      expect(e.from).toBe("EN_ROUTE");
      expect(e.to).toBe("IN_PROGRESS");
    }
  });

  it("throws JobTransitionError on a duplicate or unknown transition", () => {
    expect(() => assertTransitionAllowed("ARRIVED", "ARRIVED", complete)).toThrow(JobTransitionError);
    expect(() => assertTransitionAllowed("NOPE" as never, "IN_PROGRESS", complete)).toThrow(
      JobTransitionError
    );
  });

  it("allows the normal forward path", () => {
    expect(() => assertTransitionAllowed("ASSIGNED", "EN_ROUTE", complete)).not.toThrow();
    expect(() => assertTransitionAllowed("EN_ROUTE", "ARRIVED", complete)).not.toThrow();
    expect(() => assertTransitionAllowed("IN_PROGRESS", "COMPLETED", complete)).not.toThrow();
  });
});

describe("job state machine — before-photo gate (non-negotiable #2)", () => {
  it("REJECTS ARRIVED → IN_PROGRESS when the before-photo set is incomplete", () => {
    try {
      assertTransitionAllowed("ARRIVED", "IN_PROGRESS", incomplete);
      throw new Error("expected assertTransitionAllowed to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(JobTransitionError);
      expect((err as JobTransitionError).code).toBe("BEFORE_PHOTOS_INCOMPLETE");
    }
  });

  it("ALLOWS ARRIVED → IN_PROGRESS only when every required angle is captured", () => {
    expect(() => assertTransitionAllowed("ARRIVED", "IN_PROGRESS", complete)).not.toThrow();
  });

  it("ignores extra context properties — a client-sent 'photosComplete' flag cannot bypass the gate", () => {
    const spoofed = { ...incomplete, photosComplete: true } as JobGuardContext;
    expect(() => assertTransitionAllowed("ARRIVED", "IN_PROGRESS", spoofed)).toThrow(
      JobTransitionError
    );
  });

  it("reports exactly which required angles are still missing", () => {
    expect([...missingBeforePhotoAngles(incomplete)].sort()).toEqual(
      ["INTERIOR_FRONT", "LEFT", "RIGHT"].sort()
    );
    expect(missingBeforePhotoAngles(complete)).toEqual([]);
  });

  it("gates only ARRIVED → IN_PROGRESS on before-photos, not other transitions", () => {
    expect(() => assertTransitionAllowed("IN_PROGRESS", "COMPLETED", incomplete)).not.toThrow();
  });
});

describe("job state machine — after-photo + sign-off gate (JOB-5)", () => {
  const missingAfter: JobGuardContext = { ...complete, afterPhotoAnglesCaptured: ["FRONT", "REAR"] };
  const notSignedOff: JobGuardContext = { ...complete, signedOff: false };

  it("REJECTS IN_PROGRESS → COMPLETED when the after-photo set is incomplete", () => {
    try {
      assertTransitionAllowed("IN_PROGRESS", "COMPLETED", missingAfter);
      throw new Error("expected assertTransitionAllowed to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(JobTransitionError);
      expect((err as JobTransitionError).code).toBe("AFTER_PHOTOS_INCOMPLETE");
    }
  });

  it("REJECTS ADDITIONAL_WORK → COMPLETED when the after-photo set is incomplete", () => {
    expect(() => assertTransitionAllowed("ADDITIONAL_WORK", "COMPLETED", missingAfter)).toThrow(
      JobTransitionError
    );
  });

  it("REJECTS COMPLETED without sign-off, even with every after-photo present", () => {
    try {
      assertTransitionAllowed("IN_PROGRESS", "COMPLETED", notSignedOff);
      throw new Error("expected assertTransitionAllowed to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(JobTransitionError);
      expect((err as JobTransitionError).code).toBe("NOT_SIGNED_OFF");
    }
  });

  it("checks after-photos before sign-off (a caller sees the photo gap first)", () => {
    const both: JobGuardContext = { ...missingAfter, signedOff: false };
    expect(() => assertTransitionAllowed("IN_PROGRESS", "COMPLETED", both)).toThrow(
      expect.objectContaining({ code: "AFTER_PHOTOS_INCOMPLETE" })
    );
  });

  it("ALLOWS COMPLETED once after-photos are complete and sign-off is recorded", () => {
    expect(() => assertTransitionAllowed("IN_PROGRESS", "COMPLETED", complete)).not.toThrow();
    expect(() => assertTransitionAllowed("ADDITIONAL_WORK", "COMPLETED", complete)).not.toThrow();
  });

  it("ignores extra context properties — a client-sent 'signedOff: true' cannot be layered onto a false one", () => {
    const spoofed = { ...notSignedOff, forceComplete: true } as JobGuardContext;
    expect(() => assertTransitionAllowed("IN_PROGRESS", "COMPLETED", spoofed)).toThrow(JobTransitionError);
  });

  it("reports exactly which after-angles are still missing", () => {
    expect([...missingAfterPhotoAngles(missingAfter)].sort()).toEqual(
      ["INTERIOR_FRONT", "LEFT", "RIGHT"].sort()
    );
    expect(missingAfterPhotoAngles(complete)).toEqual([]);
  });

  it("does not gate IN_PROGRESS → ADDITIONAL_WORK on after-photos or sign-off", () => {
    const nothingReady: JobGuardContext = {
      ...missingAfter,
      signedOff: false,
    };
    expect(() => assertTransitionAllowed("IN_PROGRESS", "ADDITIONAL_WORK", nothingReady)).not.toThrow();
  });
});
