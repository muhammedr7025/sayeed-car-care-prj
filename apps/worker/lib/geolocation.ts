"use client";

/**
 * Browser Geolocation adapter (WKR-1). Behind a `Geolocator` interface so
 * `CheckInForm` is fully testable without a real device/browser location
 * prompt (same pattern as `razorpay-checkout.ts` in the Customer Portal).
 */

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Geolocator {
  getCurrentPosition(): Promise<GeoPoint>;
}

export const browserGeolocator: Geolocator = {
  getCurrentPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not available on this device."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
        () => reject(new Error("Could not get your location. Please allow location access and try again.")),
        { enableHighAccuracy: true, timeout: 10_000 }
      );
    });
  },
};
