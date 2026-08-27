import { describe, it, expect, afterEach } from "vitest";
import { browserGeolocator } from "./geolocation";

const originalGeolocation = navigator.geolocation;

afterEach(() => {
  Object.defineProperty(navigator, "geolocation", { value: originalGeolocation, configurable: true });
});

describe("browserGeolocator", () => {
  it("resolves lat/lng from the browser Geolocation API", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          success({ coords: { latitude: 12.9716, longitude: 77.5946 } } as GeolocationPosition);
        },
      },
    });

    expect(await browserGeolocator.getCurrentPosition()).toEqual({ lat: 12.9716, lng: 77.5946 });
  });

  it("rejects with a clear message when the browser denies/fails", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, error: PositionErrorCallback) => {
          error({ code: 1, message: "User denied" } as GeolocationPositionError);
        },
      },
    });

    await expect(browserGeolocator.getCurrentPosition()).rejects.toThrow(/location/i);
  });

  it("rejects when Geolocation isn't available on this device", async () => {
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
    await expect(browserGeolocator.getCurrentPosition()).rejects.toThrow(/not available/i);
  });
});
