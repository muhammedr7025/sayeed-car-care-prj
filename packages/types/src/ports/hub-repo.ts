import type { GeoPoint } from "../primitives";

/** Minimal hub location for geofenced shift check-in (WKR-1). */
export interface HubLocation {
  id: string;
  geo: GeoPoint;
}

export interface HubRecord {
  id: string;
  name: string;
  managerId: string;
  geo: GeoPoint;
}

export interface HubRepo {
  getById(id: string): Promise<HubLocation | null>;
  /** Admin zone/hub setup (ADM-4). */
  create(input: { name: string; managerId: string; geo: GeoPoint }): Promise<HubRecord>;
  setManager(hubId: string, managerId: string): Promise<HubRecord>;
}
