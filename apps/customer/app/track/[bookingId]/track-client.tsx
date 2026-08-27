"use client";

import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../../lib/trpc";
import { BookingTracker } from "../../../components/tracking/BookingTracker";

/** Connected booking tracker (TRK-1) — polls `booking.get` every 15s so the
 *  status stays live without a full page reload. */
export function TrackClient({ bookingId }: { bookingId: string }) {
  const trpc = useTRPC();
  const query = useQuery({
    ...trpc.booking.get.queryOptions({ bookingId }),
    refetchInterval: 15_000,
  });

  if (query.isLoading) {
    return (
      <main className="portal">
        <p role="status">Loading your booking…</p>
      </main>
    );
  }
  if (query.error || !query.data) {
    return (
      <main className="portal">
        <p role="alert">Could not load your booking. Please try again.</p>
      </main>
    );
  }

  return (
    <main className="portal">
      <h1>Track your booking</h1>
      <BookingTracker
        bookingStatus={query.data.booking.status}
        jobStatus={query.data.jobStatus}
        beforePhotoUrls={query.data.beforePhotoUrls}
        afterPhotoUrls={query.data.afterPhotoUrls}
      />
    </main>
  );
}
