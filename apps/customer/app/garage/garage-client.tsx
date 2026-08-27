"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";
import { VehicleForm } from "../../components/garage/VehicleForm";
import { VehicleList } from "../../components/garage/VehicleList";

/** The connected garage view (PRD §8.1, VEH-1) — `/garage` renders this once
 *  `auth()` has confirmed a session. Add/remove both refetch `vehicle.list`
 *  so the list is always the server's own view, never a client-guessed one. */
export function GarageClient() {
  const trpc = useTRPC();
  const vehicles = useQuery(trpc.vehicle.list.queryOptions());
  const addVehicle = useMutation(trpc.vehicle.add.mutationOptions());
  const removeVehicle = useMutation(trpc.vehicle.remove.mutationOptions());

  return (
    <main className="portal">
      <h1>Your garage</h1>

      <VehicleForm
        onSubmit={async (values) => {
          await addVehicle.mutateAsync(values);
          await vehicles.refetch();
        }}
      />

      {vehicles.isLoading ? <p role="status">Loading your vehicles…</p> : null}
      {vehicles.error ? <p role="alert">Could not load your vehicles. Please try again.</p> : null}
      {vehicles.data ? (
        <VehicleList
          vehicles={vehicles.data}
          onRemove={async (id) => {
            await removeVehicle.mutateAsync({ id });
            await vehicles.refetch();
          }}
        />
      ) : null}
    </main>
  );
}
