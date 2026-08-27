import { describe, it, expect } from "vitest";
import {
  pointInPolygon,
  resolveZone,
  haversineMeters,
  isWithin,
  type GeofencedZone,
} from "./geo";

// A 0.1° square around a point in Sarjapur Road, Bengaluru.
const square = [
  { lat: 12.90, lng: 77.70 },
  { lat: 13.00, lng: 77.70 },
  { lat: 13.00, lng: 77.80 },
  { lat: 12.90, lng: 77.80 },
];

describe("pointInPolygon", () => {
  it("returns true for a point clearly inside", () => {
    expect(pointInPolygon({ lat: 12.95, lng: 77.75 }, square)).toBe(true);
  });

  it("returns false for a point clearly outside", () => {
    expect(pointInPolygon({ lat: 12.95, lng: 77.90 }, square)).toBe(false);
    expect(pointInPolygon({ lat: 13.20, lng: 77.75 }, square)).toBe(false);
  });

  it("returns false for a degenerate polygon (< 3 vertices)", () => {
    expect(pointInPolygon({ lat: 12.95, lng: 77.75 }, square.slice(0, 2))).toBe(false);
  });

  it("handles a concave polygon", () => {
    const lShape = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 4 },
      { lat: 2, lng: 4 },
      { lat: 2, lng: 2 },
      { lat: 4, lng: 2 },
      { lat: 4, lng: 0 },
    ];
    expect(pointInPolygon({ lat: 1, lng: 1 }, lShape)).toBe(true); // in the foot
    expect(pointInPolygon({ lat: 3, lng: 3 }, lShape)).toBe(false); // in the notch
  });
});

describe("resolveZone", () => {
  const zones: GeofencedZone[] = [
    { id: "sarjapur", active: true, geofence: square },
    {
      id: "whitefield",
      active: true,
      geofence: [
        { lat: 12.95, lng: 77.72 },
        { lat: 13.05, lng: 77.72 },
        { lat: 13.05, lng: 77.78 },
        { lat: 12.95, lng: 77.78 },
      ],
    },
    { id: "inactive", active: false, geofence: square },
  ];

  it("returns the first active zone containing the point", () => {
    expect(resolveZone({ lat: 12.92, lng: 77.75 }, zones)?.id).toBe("sarjapur");
  });

  it("returns the first match on overlap", () => {
    // (12.98, 77.75) is inside both sarjapur and whitefield
    expect(resolveZone({ lat: 12.98, lng: 77.75 }, zones)?.id).toBe("sarjapur");
  });

  it("skips inactive zones", () => {
    const onlyInactive: GeofencedZone[] = [{ id: "x", active: false, geofence: square }];
    expect(resolveZone({ lat: 12.95, lng: 77.75 }, onlyInactive)).toBeNull();
  });

  it("returns null when no zone contains the point", () => {
    expect(resolveZone({ lat: 0, lng: 0 }, zones)).toBeNull();
  });
});

describe("haversineMeters", () => {
  it("is ~0 for the same point", () => {
    expect(haversineMeters({ lat: 12.95, lng: 77.75 }, { lat: 12.95, lng: 77.75 })).toBeCloseTo(0);
  });

  it("is ~111.2 km per degree of latitude", () => {
    const d = haversineMeters({ lat: 12, lng: 77 }, { lat: 13, lng: 77 });
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });

  it("is symmetric", () => {
    const a = { lat: 12.9352, lng: 77.6245 };
    const b = { lat: 12.9719, lng: 77.6412 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a));
  });
});

describe("isWithin", () => {
  it("is true inside the radius and false outside", () => {
    const centre = { lat: 12.95, lng: 77.75 };
    expect(isWithin({ lat: 12.9505, lng: 77.75 }, centre, 100)).toBe(true);
    expect(isWithin({ lat: 12.96, lng: 77.75 }, centre, 100)).toBe(false);
  });
});
