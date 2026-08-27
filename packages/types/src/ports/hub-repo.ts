import type { GeoPoint } from "../primitives";

/** Minimal hub location for geofenced shift check-in (WKR-1). */
export interface HubLocation {
  id: string;
  geo: GeoPoint;
}

export interface HubRepo {
  getById(id: string): Promise<HubLocation | null>;
}
