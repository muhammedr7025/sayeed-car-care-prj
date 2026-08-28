import type { GeoPoint } from "@sayyed/types";
import { haversineMeters } from "./geo";

/** Doorstep-service urban driving average (PRD §8.6) — a deliberately
 *  conservative default; real GPS-derived speed can override it once GPS-2
 *  is streaming positions. */
const DEFAULT_AVG_SPEED_KMH = 20;
/** Floor so a stalled/zero/negative speed reading never divides toward
 *  Infinity — the tracking UI always has a finite, positive-or-zero ETA to
 *  show, never a crash or a nonsense number. */
const MIN_AVG_SPEED_KMH = 1;

export interface EtaEstimate {
  distanceMeters: number;
  etaMinutes: number;
}

/**
 * Straight-line distance ÷ an average speed profile (GPS-4). Not
 * route-aware — a simple, always-available estimate that GPS-2's live
 * position stream keeps refreshing, which matters far more for accuracy
 * than road-network routing would for a same-zone doorstep visit.
 */
export function estimateEta(
  current: GeoPoint,
  destination: GeoPoint,
  avgSpeedKmh: number = DEFAULT_AVG_SPEED_KMH,
): EtaEstimate {
  const distanceMeters = haversineMeters(current, destination);
  const speed = Number.isFinite(avgSpeedKmh) && avgSpeedKmh > 0 ? avgSpeedKmh : MIN_AVG_SPEED_KMH;
  const hours = distanceMeters / 1000 / speed;
  const etaMinutes = Math.max(0, Math.round(hours * 60));
  return { distanceMeters, etaMinutes };
}
