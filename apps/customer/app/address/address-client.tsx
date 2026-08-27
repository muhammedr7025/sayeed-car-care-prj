"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";
import { QuickAddressForm } from "../../components/address/QuickAddressForm";

/**
 * Standalone address management (LOC-3). Uses `QuickAddressForm` (manual
 * entry) rather than `AddressForm` (Places autocomplete + society
 * selector) — that component is fully built and unit-tested, but its
 * `searchPlaces`/`geocodePlace` adapters need a live Google Maps key
 * (`INF-5`) to do anything real; wiring it to a route before that key
 * exists would just be a UI that always fails to find anything. This page
 * gives customers a working way to manage addresses today, on the exact
 * same `address.list`/`address.create` procedures `AddressForm` will use
 * once INF-5 lands — no API changes needed when it's swapped in.
 */
export function AddressClient() {
  const trpc = useTRPC();
  const addresses = useQuery(trpc.address.list.queryOptions());
  const createAddress = useMutation(trpc.address.create.mutationOptions());
  const [adding, setAdding] = useState(false);
  const [lastResult, setLastResult] = useState<{ serviceable: boolean } | null>(null);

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
        <QuickAddressForm
          onSubmit={async (values) => {
            const result = await createAddress.mutateAsync(values);
            await addresses.refetch();
            setLastResult({ serviceable: result.serviceable });
            setAdding(false);
          }}
        />
      ) : (
        <Button type="button" variant="ghost" onClick={() => setAdding(true)}>
          + Add a new address
        </Button>
      )}
    </main>
  );
}
