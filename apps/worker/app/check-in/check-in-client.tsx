"use client";

import { useMutation } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";
import { CheckInForm } from "../../components/shift/CheckInForm";
import { browserGeolocator } from "../../lib/geolocation";

/** The connected shift check-in view (WKR-1) — real `shift.checkIn` call;
 *  the geofence decision happens entirely server-side. */
export function CheckInClient() {
  const trpc = useTRPC();
  const checkIn = useMutation(trpc.shift.checkIn.mutationOptions());

  return (
    <main className="portal">
      <CheckInForm
        geolocator={browserGeolocator}
        onSubmit={async (values) => {
          await checkIn.mutateAsync(values);
        }}
      />
    </main>
  );
}
