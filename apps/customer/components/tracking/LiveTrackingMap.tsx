"use client";

import { useEffect, useState } from "react";
import { estimateEta } from "@sayyed/geo";
import type { GeoPoint } from "@sayyed/types";

export interface LiveTrackingMapProps {
  channel: string;
  destinationGeo: GeoPoint | null;
  initialPosition: GeoPoint | null;
  initialPositionAt: string | null;
  /**
   * Subscribes to position events on `channel`, returning an unsubscribe
   * function. Defaults to a no-op — real push delivery needs a real
   * Pusher/Ably adapter (INF2-1); until then this still shows the position
   * `booking.get`'s own 15s poll (TRK-1) refreshes via `initialPosition`,
   * just without the sub-15s live updates GPS-1's publish side already
   * supports on the backend.
   */
  subscribe?: (channel: string, onEvent: (event: string, payload: unknown) => void) => () => void;
}

function isGeoPoint(value: unknown): value is GeoPoint {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as GeoPoint).lat === "number" &&
    typeof (value as GeoPoint).lng === "number"
  );
}

const noopSubscribe: NonNullable<LiveTrackingMapProps["subscribe"]> = () => () => {};

/**
 * Live worker position + recalculated ETA for a booking (GPS-5) — reads
 * `booking:${bookingId}`'s "position" events (published by `job.updateLocation`,
 * GPS-2) and re-runs `estimateEta` (GPS-4) on each one.
 */
export function LiveTrackingMap({
  channel,
  destinationGeo,
  initialPosition,
  initialPositionAt,
  subscribe = noopSubscribe,
}: LiveTrackingMapProps) {
  const [position, setPosition] = useState(initialPosition);
  const [positionAt, setPositionAt] = useState(initialPositionAt);

  useEffect(() => {
    setPosition(initialPosition);
    setPositionAt(initialPositionAt);
  }, [initialPosition, initialPositionAt]);

  useEffect(() => {
    return subscribe(channel, (event, payload) => {
      if (event !== "position") return;
      const data = payload as { geo?: unknown; atIso?: unknown };
      if (!isGeoPoint(data.geo)) return;
      setPosition(data.geo);
      setPositionAt(typeof data.atIso === "string" ? data.atIso : null);
    });
  }, [channel, subscribe]);

  if (!position) {
    return <p>Waiting for your detailer&apos;s live location…</p>;
  }

  const eta = destinationGeo ? estimateEta(position, destinationGeo) : null;

  return (
    <section aria-label="Live location">
      <p>
        Last updated:{" "}
        {positionAt
          ? new Date(positionAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })
          : "just now"}
      </p>
      {eta ? <p role="status">Arriving in about {eta.etaMinutes} min</p> : null}
    </section>
  );
}
