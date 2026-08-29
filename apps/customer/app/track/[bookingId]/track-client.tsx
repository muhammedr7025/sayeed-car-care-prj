"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../../lib/trpc";
import { BookingTracker } from "../../../components/tracking/BookingTracker";
import { AdditionalWorkCard } from "../../../components/tracking/AdditionalWorkCard";
import { ReviewForm } from "../../../components/tracking/ReviewForm";
import { TipPrompt } from "../../../components/tracking/TipPrompt";
import { LiveTrackingMap } from "../../../components/tracking/LiveTrackingMap";
import { NpsPrompt } from "../../../components/tracking/NpsPrompt";
import { ClaimPrompt } from "../../../components/tracking/ClaimPrompt";

/** Connected booking tracker (TRK-1/AWR-2) — polls `booking.get` and any
 *  additional-work requests every 15s so the screen stays live without a
 *  reload. (Real push is `INF-6`; this is the "screen" half.) */
export function TrackClient({ bookingId }: { bookingId: string }) {
  const trpc = useTRPC();
  const query = useQuery({
    ...trpc.booking.get.queryOptions({ bookingId }),
    refetchInterval: 15_000,
  });
  const awQuery = useQuery({
    ...trpc.additionalWork.forBooking.queryOptions({ bookingId }),
    refetchInterval: 15_000,
  });
  const respond = useMutation(trpc.additionalWork.respond.mutationOptions());
  const submitReview = useMutation(trpc.review.submit.mutationOptions());
  const reviewQuery = useQuery(trpc.review.forBooking.queryOptions({ bookingId }));
  const completed = query.data?.booking.status === "COMPLETED";
  const tipQuery = useQuery({
    ...trpc.tip.forBooking.queryOptions({ bookingId }),
    enabled: completed,
  });
  const addTip = useMutation(trpc.tip.add.mutationOptions());
  const npsQuery = useQuery({
    ...trpc.nps.forBooking.queryOptions({ bookingId }),
    enabled: completed,
  });
  const submitNps = useMutation(trpc.nps.submit.mutationOptions());
  const claimQuery = useQuery({
    ...trpc.claim.forBooking.queryOptions({ bookingId }),
    enabled: completed,
  });
  const raiseClaim = useMutation(trpc.claim.raise.mutationOptions());
  // GPS-5 — only fetch a channel while the worker is actually EN_ROUTE; a
  // channel exists for every booking, but there's nothing to track outside
  // that window.
  const enRoute = query.data?.jobStatus === "EN_ROUTE";
  const channelQuery = useQuery({
    ...trpc.booking.channelFor.queryOptions({ bookingId }),
    enabled: enRoute,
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

  const pending = (awQuery.data ?? []).find((r) => r.status === "PENDING");

  return (
    <main className="portal">
      <h1>Track your booking</h1>

      {pending ? (
        <AdditionalWorkCard
          request={pending}
          onRespond={async (args) => {
            await respond.mutateAsync(args);
            await Promise.all([awQuery.refetch(), query.refetch()]);
          }}
        />
      ) : null}

      <BookingTracker
        bookingStatus={query.data.booking.status}
        jobStatus={query.data.jobStatus}
        beforePhotoUrls={query.data.beforePhotoUrls}
        afterPhotoUrls={query.data.afterPhotoUrls}
      />

      {enRoute && channelQuery.data ? (
        <LiveTrackingMap
          channel={channelQuery.data.channel}
          destinationGeo={query.data.destinationGeo ?? null}
          initialPosition={query.data.lastKnownGeo ?? null}
          initialPositionAt={query.data.lastLocationAt ?? null}
        />
      ) : null}

      {query.data.booking.status === "COMPLETED" && reviewQuery.data === null ? (
        <ReviewForm
          onSubmit={async (input) => {
            await submitReview.mutateAsync({ bookingId, ...input });
            await reviewQuery.refetch();
          }}
        />
      ) : null}

      {query.data.booking.status === "COMPLETED" && npsQuery.data === null ? (
        <NpsPrompt
          onSubmit={async (input) => {
            await submitNps.mutateAsync({ bookingId, ...input });
            await npsQuery.refetch();
          }}
        />
      ) : null}

      {query.data.booking.status === "COMPLETED" && claimQuery.data !== undefined ? (
        <ClaimPrompt
          claim={claimQuery.data}
          onSubmit={async (input) => {
            await raiseClaim.mutateAsync({ bookingId, ...input });
            await claimQuery.refetch();
          }}
        />
      ) : null}

      {query.data.booking.status === "COMPLETED" && tipQuery.data && tipQuery.data.tip === null ? (
        <TipPrompt
          presets={tipQuery.data.presets}
          maxPaise={tipQuery.data.maxPaise}
          onSubmit={async (amountPaise) => {
            await addTip.mutateAsync({ bookingId, amountPaise });
            await tipQuery.refetch();
          }}
        />
      ) : null}
    </main>
  );
}
