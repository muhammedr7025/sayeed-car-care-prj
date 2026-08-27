"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";
import { CheckInForm } from "../../components/shift/CheckInForm";
import { CheckOutPanel } from "../../components/shift/CheckOutPanel";
import { browserGeolocator } from "../../lib/geolocation";
import { getTranslations } from "@/i18n";

/** The connected shift check-in/check-out view (WKR-1) — `shift.status`
 *  decides which of `CheckInForm`/`CheckOutPanel` to show; the geofence
 *  decision for both happens entirely server-side. */
export function CheckInClient() {
  const t = getTranslations();
  const trpc = useTRPC();
  const status = useQuery(trpc.shift.status.queryOptions());
  const checkIn = useMutation(trpc.shift.checkIn.mutationOptions());
  const checkOut = useMutation(trpc.shift.checkOut.mutationOptions());

  if (status.isLoading) {
    return (
      <main className="portal">
        <p role="status">{t("checkIn.statusLoading")}</p>
      </main>
    );
  }
  if (status.error) {
    return (
      <main className="portal">
        <p role="alert">{t("checkIn.statusError")}</p>
      </main>
    );
  }

  return (
    <main className="portal">
      {status.data?.open ? (
        <CheckOutPanel
          geolocator={browserGeolocator}
          onSubmit={async (geo) => {
            await checkOut.mutateAsync({ geo });
          }}
        />
      ) : (
        <CheckInForm
          geolocator={browserGeolocator}
          onSubmit={async (values) => {
            await checkIn.mutateAsync(values);
          }}
        />
      )}
    </main>
  );
}
