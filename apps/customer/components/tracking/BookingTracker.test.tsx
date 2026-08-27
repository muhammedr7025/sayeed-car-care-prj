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

  it("shows no photo galleries when no photos have been captured yet (TRK-2)", () => {
    render(<BookingTracker bookingStatus="WORKER_ASSIGNED" jobStatus="EN_ROUTE" />);
    expect(screen.queryByRole("region", { name: /before photos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /after photos/i })).not.toBeInTheDocument();
  });

  it("shows the before-photo gallery once photos exist (TRK-2)", () => {
    render(
      <BookingTracker
        bookingStatus="WORKER_ASSIGNED"
        jobStatus="IN_PROGRESS"
        beforePhotoUrls={["https://storage.example/before-front.jpg", "https://storage.example/before-rear.jpg"]}
      />
    );
    const gallery = screen.getByRole("region", { name: /before photos/i });
    expect(gallery.querySelectorAll("img")).toHaveLength(2);
  });

  it("shows the after-photo gallery once photos exist, independent of the before gallery (TRK-2)", () => {
    render(
      <BookingTracker
        bookingStatus="COMPLETED"
        jobStatus="COMPLETED"
        afterPhotoUrls={["https://storage.example/after-front.jpg"]}
      />
    );
    expect(screen.queryByRole("region", { name: /before photos/i })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /after photos/i })).toBeInTheDocument();
  });

  it("has no accessibility violations with photo galleries present", async () => {
    const { container } = render(
      <BookingTracker
        bookingStatus="COMPLETED"
        jobStatus="COMPLETED"
        beforePhotoUrls={["https://storage.example/before-front.jpg"]}
        afterPhotoUrls={["https://storage.example/after-front.jpg"]}
      />
    );
    await expectNoA11yViolations(container);
  });
});
