"use client";

import { StatusStepper } from "@sayyed/ui";
import type { BookingStatus, JobStatus } from "@sayyed/types";

export interface BookingTrackerProps {
  bookingStatus: BookingStatus;
  /** `null` until a `Job` exists for this booking (dispatch, MGR-2). */
  jobStatus: JobStatus | null;
}

const BOOKING_STATUS_MESSAGES: Record<BookingStatus, string> = {
  DRAFT: "Finish payment to confirm your booking.",
  PENDING_PAYMENT: "Waiting for your payment to complete.",
  CONFIRMED: "Booking confirmed — we're assigning your detailer.",
  WORKER_ASSIGNED: "Your detailer has been assigned.",
  IN_SERVICE: "Your detailer is on the way or working on your vehicle.",
  COMPLETED: "Service completed.",
  CANCELLED: "This booking was cancelled.",
  NO_SHOW: "This booking was marked as a no-show.",
};

/**
 * Live booking status for the customer (PRD §8.6; TRK-1). Once a `Job`
 * exists (dispatch, MGR-2) this shows the same `StatusStepper` the worker's
 * job-execution flow drives; before that, a plain booking-status message —
 * there's no job stepper to show yet.
 */
export function BookingTracker({ bookingStatus, jobStatus }: BookingTrackerProps) {
  if (jobStatus) {
    return <StatusStepper current={jobStatus} />;
  }
  return <p role="status">{BOOKING_STATUS_MESSAGES[bookingStatus]}</p>;
}
