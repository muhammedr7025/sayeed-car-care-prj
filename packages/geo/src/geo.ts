import type { GeoPoint } from "@sayyed/types";

/**
 * Pure geo helpers (PRD §8.2 serviceability, §9.2 geofenced arrival).
 * Coordinates are WGS-84 decimal degrees; distances are metres.
 */

/** A geofenced service zone — a closed polygon ring plus an active flag. */
export interface GeofencedZone {
  id: string;
  active: boolean;
  /** Polygon vertices in order; the ring is closed implicitly. */
  geofence: readonly GeoPoint[];
}

/**
 * Ray-casting point-in-polygon. The polygon ring is closed implicitly (the last
 * vertex connects back to the first). Points exactly on an edge are not
 * guaranteed either way — callers needing that should add a tolerance buffer.
 */
export function pointInPolygon(point: GeoPoint, polygon: readonly GeoPoint[]): boolean {
  if (polygon.length < 3) return false;

  const { lng: x, lat: y } = point;
  let inside = false;

  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (!a || !b) continue;

    const straddlesY = a.lat > y !== b.lat > y;
    if (straddlesY && x < ((b.lng - a.lng) * (y - a.lat)) / (b.lat - a.lat) + a.lng) {
      inside = !inside;
    }
  }

  return inside;
}

/** The first active zone whose polygon contains `point`, or `null`. */
export function resolveZone<Z extends GeofencedZone>(
  point: GeoPoint,
  zones: readonly Z[]
): Z | null {
  return zones.find((zone) => zone.active && pointInPolygon(point, zone.geofence)) ?? null;
}

const EARTH_RADIUS_M = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance between two points, in metres. */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** True when `point` is within `radiusMeters` of `centre` (geofenced check-in). */
export function isWithin(point: GeoPoint, centre: GeoPoint, radiusMeters: number): boolean {
  return haversineMeters(point, centre) <= radiusMeters;
}
