"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";
import { AddressForm } from "../../components/address/AddressForm";
import { QuickAddressForm } from "../../components/address/QuickAddressForm";

/**
 * Standalone address management (LOC-3). `AddressForm`'s "search for your
 * address" is wired to the partnered-society directory (`society.search`/
 * `getById`) — a real, working search for the common case of a customer
 * typing their apartment complex's name, and the honest proxy for Google
 * Places until a live Maps key (`INF-5`) exists for arbitrary street
 * addresses. A "my address isn't listed" fallback drops to
 * `QuickAddressForm` (manual entry) for anything not in the directory —
 * both paths feed the identical `address.create` procedure.
 */
export function AddressClient() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const addresses = useQuery(trpc.address.list.queryOptions());
  const createAddress = useMutation(trpc.address.create.mutationOptions());
  const [adding, setAdding] = useState(false);
  const [manualEntry, setManualEntry] = useState(false);
  const [lastResult, setLastResult] = useState<{ serviceable: boolean } | null>(null);

  async function handleCreate(values: {
    line: string;
    pincode: string;
    geo: { lat: number; lng: number };
    societyId?: string;
    towerOrBlock?: string;
    flatOrUnit?: string;
    parkingSlot?: string;
  }) {
    const result = await createAddress.mutateAsync(values);
    await addresses.refetch();
    setLastResult({ serviceable: result.serviceable });
    setAdding(false);
    setManualEntry(false);
    return result;
  }

  return (
    <main className="portal">
      <h1>Your addresses</h1>

      {addresses.isLoading ? <p role="status">Loading your addresses…</p> : null}
      {addresses.error ? <p role="alert">Could not load your addresses. Please try again.</p> : null}

      {addresses.data ? (
        addresses.data.length === 0 ? (
          <p>No addresses saved yet.</p>
        ) : (
          <ul aria-label="Your addresses">
            {addresses.data.map((address) => (
              <li key={address.id}>
                {address.line} · {address.pincode}
                {address.zoneId ? "" : " (not yet serviceable)"}
              </li>
            ))}
          </ul>
        )
      ) : null}

      {lastResult ? (
        <p role="status">
          {lastResult.serviceable
            ? "We are live in your area — this address has been saved."
            : "We are not live in your area yet. We have added you to the waitlist and will notify you the moment we launch."}
        </p>
      ) : null}

      {adding ? (
        manualEntry ? (
          <QuickAddressForm onSubmit={async (values) => void (await handleCreate(values))} />
        ) : (
          <div>
            <AddressForm
              api={{
                searchPlaces: async (query) => {
                  const results = await queryClient.fetchQuery(trpc.society.search.queryOptions({ query }));
                  return results.map((s) => ({ id: s.id, description: `${s.name} · ${s.pincode}` }));
                },
                geocodePlace: async (placeId) => {
                  const society = await queryClient.fetchQuery(trpc.society.getById.queryOptions({ id: placeId }));
                  return {
                    line: society.line,
                    pincode: society.pincode,
                    geo: society.geo,
                    zoneHint: society.zoneId,
                    societyId: society.id,
                  };
                },
                listSocieties: (zoneHint) =>
                  queryClient.fetchQuery(trpc.society.list.queryOptions({ zoneId: zoneHint })),
                createAddress: handleCreate,
              }}
            />
            <Button type="button" variant="ghost" onClick={() => setManualEntry(true)}>
              My address isn&apos;t listed — enter it manually
            </Button>
          </div>
        )
      ) : (
        <Button type="button" variant="ghost" onClick={() => setAdding(true)}>
          + Add a new address
        </Button>
      )}
    </main>
  );
}
