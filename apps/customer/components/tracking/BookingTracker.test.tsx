import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BookingTracker } from "./BookingTracker";
import { expectNoA11yViolations } from "../../test/axe";

describe("BookingTracker", () => {
  it("shows a booking-status message when no Job exists yet", () => {
    render(<BookingTracker bookingStatus="CONFIRMED" jobStatus={null} />);
    expect(screen.getByRole("status")).toHaveTextContent(/assigning your detailer/i);
  });

  it("shows a distinct message for every booking status", () => {
    const statuses = [
      "DRAFT",
      "PENDING_PAYMENT",
      "CONFIRMED",
      "WORKER_ASSIGNED",
      "IN_SERVICE",
      "COMPLETED",
      "CANCELLED",
      "NO_SHOW",
    ] as const;
    const seen = new Set<string>();
    for (const status of statuses) {
      const { unmount } = render(<BookingTracker bookingStatus={status} jobStatus={null} />);
      const text = screen.getByRole("status").textContent ?? "";
      expect(seen.has(text)).toBe(false);
      seen.add(text);
      unmount();
    }
  });

  it("renders the StatusStepper once a Job exists, ignoring the booking status message", () => {
    render(<BookingTracker bookingStatus="WORKER_ASSIGNED" jobStatus="EN_ROUTE" />);
    expect(screen.getByRole("list", { name: /job status/i })).toBeInTheDocument();
    expect(screen.queryByText(/assigned to a detailer/i)).not.toBeInTheDocument();
  });

  it("has no accessibility violations in either mode", async () => {
    const { container, rerender } = render(<BookingTracker bookingStatus="CONFIRMED" jobStatus={null} />);
    await expectNoA11yViolations(container);
    rerender(<BookingTracker bookingStatus="WORKER_ASSIGNED" jobStatus="ARRIVED" />);
    await expectNoA11yViolations(container);
  });
});
