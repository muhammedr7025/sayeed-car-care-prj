"use client";

import { StatusStepper } from "@sayyed/ui";
import type { BookingStatus, JobStatus } from "@sayyed/types";

export interface BookingTrackerProps {
  bookingStatus: BookingStatus;
  /** `null` until a `Job` exists for this booking (dispatch, MGR-2). */
  jobStatus: JobStatus | null;
  /** Read-only before/after photo URLs (TRK-2) — empty until the worker has
   *  actually captured them (JOB-3/JOB-5). */
  beforePhotoUrls?: readonly string[];
  afterPhotoUrls?: readonly string[];
}

function PhotoGallery({ title, urls }: { title: string; urls: readonly string[] }) {
  if (urls.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {urls.map((url, index) => (
          <li key={url}>
            <img src={url} alt={`${title} ${index + 1}`} />
          </li>
        ))}
      </ul>
    </section>
  );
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
 * Live booking status for the customer (PRD §8.6; TRK-1/TRK-2). Once a
 * `Job` exists (dispatch, MGR-2) this shows the same `StatusStepper` the
 * worker's job-execution flow drives, plus read-only before/after photo
 * galleries once the worker has actually captured them (JOB-3/JOB-5) —
 * before that, a plain booking-status message with no galleries.
 */
export function BookingTracker({
  bookingStatus,
  jobStatus,
  beforePhotoUrls = [],
  afterPhotoUrls = [],
}: BookingTrackerProps) {
  return (
    <div>
      {jobStatus ? (
        <StatusStepper current={jobStatus} />
      ) : (
        <p role="status">{BOOKING_STATUS_MESSAGES[bookingStatus]}</p>
      )}
      <PhotoGallery title="Before photos" urls={beforePhotoUrls} />
      <PhotoGallery title="After photos" urls={afterPhotoUrls} />
    </div>
  );
}
