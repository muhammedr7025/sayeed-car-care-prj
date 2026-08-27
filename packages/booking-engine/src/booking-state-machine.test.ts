import { describe, it, expect } from "vitest";
import {
  ALLOWED_BOOKING_TRANSITIONS,
  assertBookingTransitionAllowed,
  canBookingTransition,
  BookingTransitionError,
} from "./booking-state-machine";
import { BOOKING_STATUSES } from "@sayyed/types";

const TERMINAL = new Set(["COMPLETED", "CANCELLED", "NO_SHOW"]);

describe("booking lifecycle — transition table", () => {
  it("declares CONFIRMED before any worker assignment", () => {
    expect([...ALLOWED_BOOKING_TRANSITIONS.CONFIRMED]).toContain("WORKER_ASSIGNED");
  });

  it("treats COMPLETED, CANCELLED and NO_SHOW as terminal", () => {
    for (const status of ["COMPLETED", "CANCELLED", "NO_SHOW"] as const) {
      expect([...ALLOWED_BOOKING_TRANSITIONS[status]]).toEqual([]);
    }
  });

  it("rejects CONFIRMED → COMPLETED (skipping IN_SERVICE) as illegal", () => {
    expect(canBookingTransition("CONFIRMED", "COMPLETED")).toBe(false);
    try {
      assertBookingTransitionAllowed("CONFIRMED", "COMPLETED");
      throw new Error("expected assertBookingTransitionAllowed to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(BookingTransitionError);
      expect((err as BookingTransitionError).code).toBe("ILLEGAL_TRANSITION");
    }
  });

  it("allows CANCELLED from every non-terminal state", () => {
    for (const from of BOOKING_STATUSES) {
      if (TERMINAL.has(from)) continue;
      expect(canBookingTransition(from, "CANCELLED")).toBe(true);
    }
  });

  it("makes NO_SHOW reachable only from WORKER_ASSIGNED", () => {
    for (const from of BOOKING_STATUSES) {
      expect(canBookingTransition(from, "NO_SHOW")).toBe(from === "WORKER_ASSIGNED");
    }
  });
});

describe("booking lifecycle — prepay gate (PRD §6)", () => {
  it("rejects PENDING_PAYMENT → CONFIRMED until a payment is captured", () => {
    try {
      assertBookingTransitionAllowed("PENDING_PAYMENT", "CONFIRMED");
      throw new Error("expected assertBookingTransitionAllowed to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(BookingTransitionError);
      expect((err as BookingTransitionError).code).toBe("PAYMENT_NOT_CAPTURED");
    }
    expect(() =>
      assertBookingTransitionAllowed("PENDING_PAYMENT", "CONFIRMED", { paymentCaptured: false })
    ).toThrow(/payment/i);
  });

  it("allows PENDING_PAYMENT → CONFIRMED once payment is captured", () => {
    expect(() =>
      assertBookingTransitionAllowed("PENDING_PAYMENT", "CONFIRMED", { paymentCaptured: true })
    ).not.toThrow();
  });

  it("does not require a payment context for other transitions", () => {
    expect(() => assertBookingTransitionAllowed("DRAFT", "PENDING_PAYMENT")).not.toThrow();
    expect(() => assertBookingTransitionAllowed("WORKER_ASSIGNED", "IN_SERVICE")).not.toThrow();
  });

  describe("pay-after-service (PAY-3): DRAFT → CONFIRMED", () => {
    it("rejects it unless the zone allows pay-after", () => {
      try {
        assertBookingTransitionAllowed("DRAFT", "CONFIRMED");
        throw new Error("expected assertBookingTransitionAllowed to throw");
      } catch (err) {
        expect(err).toBeInstanceOf(BookingTransitionError);
        expect((err as BookingTransitionError).code).toBe("PAY_AFTER_NOT_ALLOWED");
      }
      expect(() =>
        assertBookingTransitionAllowed("DRAFT", "CONFIRMED", { payAfterAllowed: false })
      ).toThrow(/pay-after/i);
    });

    it("allows it when the zone allows pay-after", () => {
      expect(() =>
        assertBookingTransitionAllowed("DRAFT", "CONFIRMED", { payAfterAllowed: true })
      ).not.toThrow();
    });

    it("still requires captured payment for the normal PENDING_PAYMENT → CONFIRMED path", () => {
      expect(() =>
        assertBookingTransitionAllowed("PENDING_PAYMENT", "CONFIRMED", { payAfterAllowed: true })
      ).toThrow(/payment/i);
    });
  });
});
